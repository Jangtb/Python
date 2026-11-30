import "server-only";
import { assessContent } from "@/server/antispam";
import { uuid } from "@/server/auth/crypto";
import { bool, getDb, isoAgo, json, nowIso, type SqlDb } from "@/server/db";
import type { SqlStatement } from "@/server/db/sql";
import type { Moderation, Profile, Report, ReportTarget, ThreadKind, ThreadStatus } from "@/server/db/types";
import { AppError } from "@/server/errors";
import { mapProfile, type ProfileRow, type Viewer } from "./accounts";

/* ============================ Permisos ============================ */

export function isModerator(viewer: Viewer | null): boolean {
  return viewer?.user.role === "moderator" || viewer?.user.role === "admin";
}

function requireParticipant(viewer: Viewer | null): Viewer {
  if (!viewer) throw new AppError("unauthenticated", "Inicia sesión para participar.");
  if (!viewer.user.emailVerifiedAt) throw new AppError("unverified", "Confirma tu correo para participar: entra con el enlace que te enviamos.");
  return viewer;
}

function requireModerator(viewer: Viewer | null): Viewer {
  if (!viewer || !isModerator(viewer)) throw new AppError("forbidden", "No tienes permisos para esta acción.");
  return viewer;
}

/** Condición SQL de visibilidad para publicaciones o comentarios (alias `x`). */
function visibleSql(viewer: Viewer | null, alias: string): { sql: string; params: string[] } {
  if (isModerator(viewer)) return { sql: "1 = 1", params: [] };
  if (viewer) return { sql: `(${alias}.moderation = 'published' OR ${alias}.authorId = ?)`, params: [viewer.user.id] };
  return { sql: `${alias}.moderation = 'published'`, params: [] };
}

/* ============================ Vistas ============================ */

export interface AuthorSummary {
  handle: string;
  displayName: string;
  specialty: string;
}

export interface ThreadSummary {
  id: string;
  kind: ThreadKind;
  title: string;
  excerpt: string;
  categorySlug: string;
  tags: string[];
  proposalType: string | null;
  status: ThreadStatus;
  moderation: Moderation;
  author: AuthorSummary;
  createdAt: string;
  lastActivityAt: string;
  commentCount: number;
  voteCount: number;
  viewerVoted: boolean;
  hasSolution: boolean;
  isDemo: boolean;
}

export interface CommentView {
  id: string;
  body: string;
  author: AuthorSummary;
  authorId: string;
  createdAt: string;
  moderation: Moderation;
  isSolution: boolean;
  isDemo: boolean;
}

export interface ThreadDetail extends ThreadSummary {
  body: string;
  authorId: string;
  locked: boolean;
  solutionCommentId: string | null;
  comments: CommentView[];
  permissions: {
    canComment: boolean;
    canVote: boolean;
    canMarkSolution: boolean;
    canModerate: boolean;
    canChangeStatus: boolean;
  };
}

function excerpt(text: string, max = 220): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

const author = (r: { handle: string | null; displayName: string | null; specialty: string | null }): AuthorSummary => ({
  handle: r.handle ?? "",
  displayName: r.displayName ?? "Miembro",
  specialty: r.specialty ?? "",
});

interface ThreadRow {
  id: string;
  kind: ThreadKind;
  title: string;
  body: string;
  categorySlug: string;
  tags: string;
  proposalType: string | null;
  authorId: string;
  status: ThreadStatus;
  moderation: Moderation;
  solutionCommentId: string | null;
  locked: number;
  isDemo: number;
  createdAt: string;
  lastActivityAt: string;
  handle: string | null;
  displayName: string | null;
  specialty: string | null;
  commentCount: number;
  voteCount: number;
  viewerVoted: number;
}

/** SELECT base de publicaciones con autor y contadores (el parámetro ? es el id del visitante). */
const THREAD_SELECT = `
  SELECT t.*, p.handle, p.displayName, p.specialty,
         (SELECT COUNT(*) FROM comments c WHERE c.threadId = t.id AND c.moderation = 'published') AS commentCount,
         (SELECT COUNT(*) FROM votes v WHERE v.threadId = t.id) AS voteCount,
         EXISTS (SELECT 1 FROM votes v WHERE v.threadId = t.id AND v.userId = ?) AS viewerVoted
    FROM threads t LEFT JOIN profiles p ON p.userId = t.authorId`;

function summarize(r: ThreadRow): ThreadSummary {
  return {
    id: r.id,
    kind: r.kind,
    title: r.title,
    excerpt: excerpt(r.body),
    categorySlug: r.categorySlug,
    tags: json<string[]>(r.tags, []),
    proposalType: r.proposalType,
    status: r.status,
    moderation: r.moderation,
    author: author(r),
    createdAt: r.createdAt,
    lastActivityAt: r.lastActivityAt,
    commentCount: Number(r.commentCount),
    voteCount: Number(r.voteCount),
    viewerVoted: bool(r.viewerVoted),
    hasSolution: Boolean(r.solutionCommentId),
    isDemo: bool(r.isDemo),
  };
}

/* ============================ Consultas ============================ */

export type ThreadSort = "recent" | "activity" | "top";

export interface ThreadQuery {
  kind: ThreadKind;
  category?: string;
  status?: ThreadStatus | "unanswered";
  tag?: string;
  q?: string;
  sort?: ThreadSort;
  limit?: number;
}

export async function listThreads(query: ThreadQuery, viewer: Viewer | null): Promise<ThreadSummary[]> {
  const db = await getDb();
  const where: string[] = ["t.kind = ?", "t.moderation = 'published'"];
  const params: (string | number)[] = [viewer?.user.id ?? "", query.kind];
  if (query.category) {
    where.push("t.categorySlug = ?");
    params.push(query.category);
  }
  if (query.tag) {
    where.push("EXISTS (SELECT 1 FROM json_each(t.tags) WHERE json_each.value = ?)");
    params.push(query.tag);
  }
  if (query.status === "unanswered") {
    where.push("t.status <> 'archived'", "NOT EXISTS (SELECT 1 FROM comments c WHERE c.threadId = t.id AND c.moderation = 'published')");
  } else if (query.status) {
    where.push("t.status = ?");
    params.push(query.status);
  } else {
    where.push("t.status <> 'archived'");
  }
  const sort = query.sort ?? (query.kind === "proposal" ? "top" : "activity");
  const order =
    sort === "top" ? "voteCount DESC, t.lastActivityAt DESC" : sort === "recent" ? "t.createdAt DESC" : "t.lastActivityAt DESC";
  // La búsqueda por texto ignora tildes, por eso se filtra después en JS.
  const needle = query.q ? normalize(query.q.trim()) : "";
  const limit = !needle && query.limit ? ` LIMIT ${Math.max(1, Math.floor(query.limit))}` : "";
  const rows = await db.all<ThreadRow>(`${THREAD_SELECT} WHERE ${where.join(" AND ")} ORDER BY ${order}${limit}`, ...params);
  let out = rows.map(summarize);
  if (needle) {
    out = rows.filter((r) => normalize(`${r.title} ${r.body} ${json<string[]>(r.tags, []).join(" ")}`).includes(needle)).map(summarize);
    if (query.limit) out = out.slice(0, query.limit);
  }
  return out;
}

/** Publicaciones propias que esperan revisión o no se publicaron (solo las ve su autor). */
export async function listOwnUnpublished(viewer: Viewer | null, kind: ThreadKind): Promise<ThreadSummary[]> {
  if (!viewer) return [];
  const db = await getDb();
  const rows = await db.all<ThreadRow>(
    `${THREAD_SELECT} WHERE t.kind = ? AND t.authorId = ? AND t.moderation <> 'published' ORDER BY t.createdAt DESC`,
    viewer.user.id,
    kind,
    viewer.user.id,
  );
  return rows.map(summarize);
}

export async function getThread(id: string, viewer: Viewer | null): Promise<ThreadDetail | null> {
  const db = await getDb();
  const vis = visibleSql(viewer, "t");
  const t = await db.first<ThreadRow>(`${THREAD_SELECT} WHERE t.id = ? AND ${vis.sql}`, viewer?.user.id ?? "", id, ...vis.params);
  if (!t) return null;
  const moderator = isModerator(viewer);
  const isAuthor = viewer?.user.id === t.authorId;
  const verified = Boolean(viewer?.user.emailVerifiedAt);
  const open = t.moderation === "published" && !bool(t.locked) && t.status !== "archived";

  const cvis = visibleSql(viewer, "c");
  const comments = await db.all<{
    id: string;
    body: string;
    authorId: string;
    createdAt: string;
    moderation: Moderation;
    isDemo: number;
    handle: string | null;
    displayName: string | null;
    specialty: string | null;
  }>(
    `SELECT c.*, p.handle, p.displayName, p.specialty FROM comments c LEFT JOIN profiles p ON p.userId = c.authorId
      WHERE c.threadId = ? AND ${cvis.sql} ORDER BY c.createdAt ASC`,
    id,
    ...cvis.params,
  );

  return {
    ...summarize(t),
    body: t.body,
    authorId: t.authorId,
    locked: bool(t.locked),
    solutionCommentId: t.solutionCommentId,
    comments: comments.map((c) => ({
      id: c.id,
      body: c.body,
      author: author(c),
      authorId: c.authorId,
      createdAt: c.createdAt,
      moderation: c.moderation,
      isSolution: c.id === t.solutionCommentId,
      isDemo: bool(c.isDemo),
    })),
    permissions: {
      canComment: Boolean(viewer) && open,
      canVote: verified && t.moderation === "published" && !isAuthor,
      canMarkSolution: t.kind === "discussion" && (isAuthor || moderator) && t.moderation === "published",
      canModerate: moderator,
      canChangeStatus: (isAuthor || moderator) && t.moderation === "published",
    },
  };
}

export async function categoryCounts(kind: ThreadKind): Promise<Record<string, number>> {
  const db = await getDb();
  const rows = await db.all<{ categorySlug: string; n: number }>(
    `SELECT categorySlug, COUNT(*) AS n FROM threads WHERE kind = ? AND moderation = 'published' AND status <> 'archived' GROUP BY categorySlug`,
    kind,
  );
  return Object.fromEntries(rows.map((r) => [r.categorySlug, Number(r.n)]));
}

export async function popularTags(limit = 10): Promise<{ tag: string; count: number }[]> {
  const db = await getDb();
  const rows = await db.all<{ tag: string; n: number }>(
    `SELECT j.value AS tag, COUNT(*) AS n FROM threads t, json_each(t.tags) j
      WHERE t.moderation = 'published' GROUP BY j.value ORDER BY n DESC, j.value ASC LIMIT ?`,
    limit,
  );
  return rows.map((r) => ({ tag: r.tag, count: Number(r.n) }));
}

export interface MemberSummary extends AuthorSummary {
  contributions: number;
}

export async function activeMembers(limit = 5): Promise<MemberSummary[]> {
  const db = await getDb();
  const since = isoAgo(90 * 86_400_000);
  const rows = await db.all<{ handle: string; displayName: string; specialty: string; n: number }>(
    `SELECT p.handle, p.displayName, p.specialty, COUNT(*) AS n FROM (
        SELECT authorId FROM threads WHERE moderation = 'published' AND createdAt > ?
        UNION ALL
        SELECT authorId FROM comments WHERE moderation = 'published' AND createdAt > ?
      ) a JOIN profiles p ON p.userId = a.authorId JOIN users u ON u.id = a.authorId AND u.status = 'active'
      GROUP BY a.authorId ORDER BY n DESC LIMIT ?`,
    since,
    since,
    limit,
  );
  return rows.map((r) => ({ handle: r.handle, displayName: r.displayName, specialty: r.specialty, contributions: Number(r.n) }));
}

export interface PublicMember {
  profile: Omit<Profile, "userId">;
  joinedAt: string;
  isDemo: boolean;
  threads: ThreadSummary[];
  commentCount: number;
  solutionsCount: number;
}

export async function getMember(handle: string, viewer: Viewer | null): Promise<PublicMember | null> {
  const db = await getDb();
  const row = await db.first<ProfileRow & { joinedAt: string; isDemo: number }>(
    `SELECT p.*, u.createdAt AS joinedAt, u.isDemo FROM profiles p JOIN users u ON u.id = p.userId WHERE p.handle = ? AND u.status = 'active'`,
    handle,
  );
  if (!row) return null;
  const { userId, ...publicProfile } = mapProfile(row);
  const [threads, counts] = await Promise.all([
    db.all<ThreadRow>(`${THREAD_SELECT} WHERE t.authorId = ? AND t.moderation = 'published' ORDER BY t.createdAt DESC`, viewer?.user.id ?? "", userId),
    db.first<{ comments: number; solutions: number }>(
      `SELECT (SELECT COUNT(*) FROM comments WHERE authorId = ? AND moderation = 'published') AS comments,
              (SELECT COUNT(*) FROM threads t JOIN comments c ON c.id = t.solutionCommentId WHERE c.authorId = ? AND c.moderation = 'published') AS solutions`,
      userId,
      userId,
    ),
  ]);
  return {
    profile: publicProfile,
    joinedAt: row.joinedAt,
    isDemo: bool(row.isDemo),
    threads: threads.map(summarize),
    commentCount: Number(counts?.comments ?? 0),
    solutionsCount: Number(counts?.solutions ?? 0),
  };
}

/* ============================ Escrituras ============================ */

async function countSince(db: SqlDb, table: "threads" | "comments", authorId: string, windowMs: number): Promise<number> {
  const row = await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} WHERE authorId = ? AND createdAt > ?`, authorId, isoAgo(windowMs));
  return Number(row?.n ?? 0);
}

const auditStmt = (actorId: string, action: string, targetType: string, targetId: string, note: string | null = null): SqlStatement => ({
  sql: `INSERT INTO audit (id, actorId, action, targetType, targetId, note, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  params: [uuid(), actorId, action, targetType, targetId, note, nowIso()],
});

async function currentTrust(db: SqlDb, viewer: Viewer): Promise<boolean> {
  const row = await db.first<{ trustLevel: number }>(`SELECT trustLevel FROM users WHERE id = ?`, viewer.user.id);
  return row?.trustLevel === 1 || isModerator(viewer);
}

export interface CreateThreadInput {
  title: string;
  body: string;
  categorySlug: string;
  tags: string[];
  proposalType?: string | null;
}

export async function createThread(viewerInput: Viewer | null, kind: ThreadKind, input: CreateThreadInput): Promise<{ id: string; moderation: Moderation }> {
  const viewer = requireParticipant(viewerInput);
  const db = await getDb();
  const trusted = await currentTrust(db, viewer);
  const perHour = trusted ? 5 : 2;
  if ((await countSince(db, "threads", viewer.user.id, 3_600_000)) >= perHour) {
    throw new AppError("rate_limited", `Puedes crear hasta ${perHour} publicaciones por hora. Inténtalo más tarde.`);
  }
  const recent = await db.all<{ title: string }>(`SELECT title FROM threads WHERE authorId = ? AND createdAt > ?`, viewer.user.id, isoAgo(86_400_000));
  if (recent.some((r) => normalize(r.title) === normalize(input.title))) {
    throw new AppError("conflict", "Ya publicaste algo con ese mismo título hoy.", { title: "Título duplicado." });
  }
  const assessment = assessContent(`${input.title}\n${input.body}`, trusted ? 1 : 0);
  if (assessment.verdict === "reject") throw new AppError("spam", assessment.reason ?? "El contenido no cumple las normas.");
  const moderation: Moderation = trusted && assessment.verdict === "ok" ? "published" : "pending";
  const id = uuid();
  const now = nowIso();
  await db.run(
    `INSERT INTO threads (id, kind, title, body, categorySlug, tags, proposalType, authorId, status, moderation, solutionCommentId, locked, isDemo, createdAt, updatedAt, lastActivityAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, NULL, 0, 0, ?, ?, ?)`,
    id,
    kind,
    input.title,
    input.body,
    input.categorySlug,
    JSON.stringify(input.tags),
    kind === "proposal" ? (input.proposalType ?? null) : null,
    viewer.user.id,
    moderation,
    now,
    now,
    now,
  );
  return { id, moderation };
}

export async function addComment(viewerInput: Viewer | null, threadId: string, body: string): Promise<{ id: string; moderation: Moderation }> {
  const viewer = requireParticipant(viewerInput);
  const db = await getDb();
  const thread = await db.first<{ moderation: string; locked: number; status: string }>(`SELECT moderation, locked, status FROM threads WHERE id = ?`, threadId);
  if (!thread || thread.moderation !== "published") throw new AppError("not_found", "La conversación no existe o no está disponible.");
  if (bool(thread.locked) || thread.status === "archived") throw new AppError("forbidden", "Esta conversación está cerrada a nuevos comentarios.");
  const trusted = await currentTrust(db, viewer);
  const perHour = trusted ? 20 : 8;
  if ((await countSince(db, "comments", viewer.user.id, 3_600_000)) >= perHour) {
    throw new AppError("rate_limited", "Has comentado muchas veces en poco tiempo. Espera unos minutos.");
  }
  const assessment = assessContent(body, trusted ? 1 : 0);
  if (assessment.verdict === "reject") throw new AppError("spam", assessment.reason ?? "El comentario no cumple las normas.");
  const moderation: Moderation = assessment.verdict === "ok" ? "published" : "pending";
  const id = uuid();
  const now = nowIso();
  const statements: SqlStatement[] = [
    { sql: `INSERT INTO comments (id, threadId, parentId, authorId, body, moderation, isDemo, createdAt) VALUES (?, ?, NULL, ?, ?, ?, 0, ?)`, params: [id, threadId, viewer.user.id, body, moderation, now] },
  ];
  if (moderation === "published") {
    statements.push({
      sql: `UPDATE threads SET lastActivityAt = ?, status = CASE WHEN status = 'open' THEN 'discussion' ELSE status END WHERE id = ?`,
      params: [now, threadId],
    });
  }
  await db.batch(statements);
  return { id, moderation };
}

export async function toggleVote(viewerInput: Viewer | null, threadId: string): Promise<{ voted: boolean; count: number }> {
  const viewer = requireParticipant(viewerInput);
  const db = await getDb();
  const thread = await db.first<{ moderation: string; authorId: string }>(`SELECT moderation, authorId FROM threads WHERE id = ?`, threadId);
  if (!thread || thread.moderation !== "published") throw new AppError("not_found", "Publicación no disponible.");
  if (thread.authorId === viewer.user.id) throw new AppError("forbidden", "No puedes votar tu propia publicación.");
  const removed = await db.run(`DELETE FROM votes WHERE threadId = ? AND userId = ?`, threadId, viewer.user.id);
  if (removed.changes === 0) await db.run(`INSERT OR IGNORE INTO votes (threadId, userId, createdAt) VALUES (?, ?, ?)`, threadId, viewer.user.id, nowIso());
  const count = await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM votes WHERE threadId = ?`, threadId);
  return { voted: removed.changes === 0, count: Number(count?.n ?? 0) };
}

export async function setSolution(viewerInput: Viewer | null, threadId: string, commentId: string | null): Promise<void> {
  const viewer = requireParticipant(viewerInput);
  const db = await getDb();
  const thread = await db.first<{ authorId: string; kind: string }>(`SELECT authorId, kind FROM threads WHERE id = ?`, threadId);
  if (!thread || thread.kind !== "discussion") throw new AppError("not_found", "Conversación no encontrada.");
  if (thread.authorId !== viewer.user.id && !isModerator(viewer)) {
    throw new AppError("forbidden", "Solo quien publicó la consulta o un moderador puede marcar la solución.");
  }
  const now = nowIso();
  if (commentId) {
    const ok = await db.first(`SELECT 1 AS x FROM comments WHERE id = ? AND threadId = ? AND moderation = 'published'`, commentId, threadId);
    if (!ok) throw new AppError("not_found", "Respuesta no encontrada.");
    await db.batch([
      { sql: `UPDATE threads SET solutionCommentId = ?, status = 'resolved', updatedAt = ? WHERE id = ?`, params: [commentId, now, threadId] },
      auditStmt(viewer.user.id, "solution.mark", "thread", threadId),
    ]);
  } else {
    await db.batch([
      {
        sql: `UPDATE threads SET solutionCommentId = NULL, updatedAt = ?,
                status = CASE WHEN EXISTS (SELECT 1 FROM comments WHERE threadId = ? AND moderation = 'published') THEN 'discussion' ELSE 'open' END
              WHERE id = ?`,
        params: [now, threadId, threadId],
      },
      auditStmt(viewer.user.id, "solution.unmark", "thread", threadId),
    ]);
  }
}

export async function changeThreadStatus(viewerInput: Viewer | null, threadId: string, status: ThreadStatus): Promise<void> {
  const viewer = requireParticipant(viewerInput);
  const db = await getDb();
  const thread = await db.first<{ authorId: string }>(`SELECT authorId FROM threads WHERE id = ?`, threadId);
  if (!thread) throw new AppError("not_found", "Publicación no encontrada.");
  const isAuthor = thread.authorId === viewer.user.id;
  if (!isModerator(viewer) && !(isAuthor && (status === "resolved" || status === "discussion" || status === "open"))) {
    throw new AppError("forbidden", "No tienes permisos para cambiar este estado.");
  }
  await db.batch([
    {
      sql: `UPDATE threads SET status = ?, solutionCommentId = CASE WHEN ? = 'resolved' THEN solutionCommentId ELSE NULL END, updatedAt = ? WHERE id = ?`,
      params: [status, status, nowIso(), threadId],
    },
    auditStmt(viewer.user.id, `status.${status}`, "thread", threadId),
  ]);
}

export const AUTO_HIDE_REPORTS = 3;

const targetTable = (t: ReportTarget) => (t === "thread" ? "threads" : "comments");

export async function reportContent(
  viewerInput: Viewer | null,
  input: { targetType: ReportTarget; targetId: string; reason: Report["reason"]; details: string },
): Promise<{ autoHidden: boolean }> {
  const viewer = requireParticipant(viewerInput);
  const db = await getDb();
  const table = targetTable(input.targetType);
  const target = await db.first<{ authorId: string }>(`SELECT authorId FROM ${table} WHERE id = ?`, input.targetId);
  if (!target) throw new AppError("not_found", "Contenido no encontrado.");
  if (target.authorId === viewer.user.id) throw new AppError("forbidden", "No puedes reportar tu propio contenido.");
  const recent = await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM reports WHERE reporterId = ? AND createdAt > ?`, viewer.user.id, isoAgo(3_600_000));
  if (Number(recent?.n ?? 0) >= 10) throw new AppError("rate_limited", "Has enviado muchos reportes en poco tiempo.");
  // El índice único parcial impide dos reportes abiertos de la misma persona.
  const inserted = await db.run(
    `INSERT OR IGNORE INTO reports (id, targetType, targetId, reporterId, reason, details, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`,
    uuid(),
    input.targetType,
    input.targetId,
    viewer.user.id,
    input.reason,
    input.details,
    nowIso(),
  );
  if (inserted.changes !== 1) throw new AppError("conflict", "Ya reportaste este contenido. El equipo de moderación lo revisará.");
  // Ocultamiento preventivo atómico al alcanzar el umbral de personas distintas.
  const hidden = await db.run(
    `UPDATE ${table} SET moderation = 'hidden' WHERE id = ? AND moderation = 'published'
       AND (SELECT COUNT(DISTINCT reporterId) FROM reports WHERE targetId = ? AND status = 'open') >= ?`,
    input.targetId,
    input.targetId,
    AUTO_HIDE_REPORTS,
  );
  if (hidden.changes === 1) await db.batch([auditStmt(viewer.user.id, "auto_hide", input.targetType, input.targetId, `${AUTO_HIDE_REPORTS}+ reportes`)]);
  return { autoHidden: hidden.changes === 1 };
}

/* ============================ Moderación ============================ */

export type ModerationAction = "approve" | "reject" | "hide" | "restore" | "lock" | "unlock" | "archive";

const resolveReportsStmt = (targetId: string, moderatorId: string): SqlStatement => ({
  sql: `UPDATE reports SET status = 'resolved', resolvedBy = ?, resolvedAt = ? WHERE targetId = ? AND status = 'open'`,
  params: [moderatorId, nowIso(), targetId],
});

export async function moderateThread(viewerInput: Viewer | null, threadId: string, action: ModerationAction, note: string | null = null): Promise<void> {
  const viewer = requireModerator(viewerInput);
  const db = await getDb();
  const thread = await db.first<{ authorId: string }>(`SELECT authorId FROM threads WHERE id = ?`, threadId);
  if (!thread) throw new AppError("not_found", "Publicación no encontrada.");
  const now = nowIso();
  const updates: Record<ModerationAction, string> = {
    approve: `moderation = 'published', lastActivityAt = ?`,
    restore: `moderation = 'published', lastActivityAt = ?`,
    reject: `moderation = 'rejected', updatedAt = ?`,
    hide: `moderation = 'hidden', updatedAt = ?`,
    lock: `locked = 1, updatedAt = ?`,
    unlock: `locked = 0, updatedAt = ?`,
    archive: `status = 'archived', updatedAt = ?`,
  };
  const statements: SqlStatement[] = [{ sql: `UPDATE threads SET ${updates[action]} WHERE id = ?`, params: [now, threadId] }];
  // Una publicación aprobada convierte al autor en miembro de confianza.
  if (action === "approve") statements.push({ sql: `UPDATE users SET trustLevel = 1 WHERE id = ?`, params: [thread.authorId] });
  if (["approve", "reject", "hide", "restore"].includes(action)) statements.push(resolveReportsStmt(threadId, viewer.user.id));
  statements.push(auditStmt(viewer.user.id, `thread.${action}`, "thread", threadId, note));
  await db.batch(statements);
}

export async function moderateComment(viewerInput: Viewer | null, commentId: string, action: "approve" | "reject" | "hide" | "restore"): Promise<void> {
  const viewer = requireModerator(viewerInput);
  const db = await getDb();
  const comment = await db.first<{ threadId: string; authorId: string }>(`SELECT threadId, authorId FROM comments WHERE id = ?`, commentId);
  if (!comment) throw new AppError("not_found", "Comentario no encontrado.");
  const moderation = action === "approve" || action === "restore" ? "published" : action === "reject" ? "rejected" : "hidden";
  const now = nowIso();
  const statements: SqlStatement[] = [{ sql: `UPDATE comments SET moderation = ? WHERE id = ?`, params: [moderation, commentId] }];
  if (moderation === "published") {
    statements.push({
      sql: `UPDATE threads SET lastActivityAt = ?, status = CASE WHEN status = 'open' THEN 'discussion' ELSE status END WHERE id = ?`,
      params: [now, comment.threadId],
    });
  } else {
    statements.push({
      sql: `UPDATE threads SET solutionCommentId = NULL, status = 'discussion' WHERE id = ? AND solutionCommentId = ?`,
      params: [comment.threadId, commentId],
    });
  }
  if (action === "approve") statements.push({ sql: `UPDATE users SET trustLevel = 1 WHERE id = ?`, params: [comment.authorId] });
  statements.push(resolveReportsStmt(commentId, viewer.user.id), auditStmt(viewer.user.id, `comment.${action}`, "comment", commentId));
  await db.batch(statements);
}

export async function dismissReports(viewerInput: Viewer | null, targetId: string): Promise<void> {
  const viewer = requireModerator(viewerInput);
  const db = await getDb();
  await db.batch([
    { sql: `UPDATE reports SET status = 'dismissed', resolvedBy = ?, resolvedAt = ? WHERE targetId = ? AND status = 'open'`, params: [viewer.user.id, nowIso(), targetId] },
    auditStmt(viewer.user.id, "reports.dismiss", "target", targetId),
  ]);
}

export interface QueueItem {
  targetType: ReportTarget;
  id: string;
  threadId: string;
  threadKind: ThreadKind;
  title: string;
  body: string;
  author: AuthorSummary;
  moderation: Moderation;
  createdAt: string;
  reports: { reason: Report["reason"]; details: string; createdAt: string }[];
}

export async function moderationQueue(viewerInput: Viewer | null): Promise<{ pending: QueueItem[]; reported: QueueItem[] }> {
  requireModerator(viewerInput);
  const db = await getDb();
  const reports = await db.all<{ targetId: string; reason: Report["reason"]; details: string; createdAt: string }>(
    `SELECT targetId, reason, details, createdAt FROM reports WHERE status = 'open' ORDER BY createdAt DESC`,
  );
  const reportsFor = (id: string) => reports.filter((r) => r.targetId === id).map(({ targetId: _t, ...r }) => r);
  const reportedIds = new Set(reports.map((r) => r.targetId));

  type Row = { id: string; threadId: string; threadKind: ThreadKind; title: string; body: string; moderation: Moderation; createdAt: string; handle: string | null; displayName: string | null; specialty: string | null };
  const threads = await db.all<Row>(
    `SELECT t.id, t.id AS threadId, t.kind AS threadKind, t.title, t.body, t.moderation, t.createdAt, p.handle, p.displayName, p.specialty
       FROM threads t LEFT JOIN profiles p ON p.userId = t.authorId
      WHERE t.moderation = 'pending' OR t.id IN (SELECT targetId FROM reports WHERE status = 'open')`,
  );
  const comments = await db.all<Row>(
    `SELECT c.id, c.threadId, t.kind AS threadKind, ('Comentario en «' || t.title || '»') AS title, c.body, c.moderation, c.createdAt, p.handle, p.displayName, p.specialty
       FROM comments c JOIN threads t ON t.id = c.threadId LEFT JOIN profiles p ON p.userId = c.authorId
      WHERE c.moderation = 'pending' OR c.id IN (SELECT targetId FROM reports WHERE status = 'open')`,
  );
  const toItem = (targetType: ReportTarget) => (r: Row): QueueItem => ({
    targetType,
    id: r.id,
    threadId: r.threadId,
    threadKind: r.threadKind,
    title: r.title,
    body: r.body,
    author: author(r),
    moderation: r.moderation,
    createdAt: r.createdAt,
    reports: reportsFor(r.id),
  });
  const all = [...threads.map(toItem("thread")), ...comments.map(toItem("comment"))];
  return {
    pending: all.filter((i) => i.moderation === "pending").sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    reported: all.filter((i) => i.moderation !== "pending" && reportedIds.has(i.id)).sort((a, b) => b.reports.length - a.reports.length),
  };
}
