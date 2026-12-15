import "server-only";
import { integrations, serverEnv } from "@/config/env";
import { site } from "@/config/site";
import { createToken, sha256, uuid } from "@/server/auth/crypto";
import { bool, getDb, isoAgo, nowIso } from "@/server/db";
import type { AuditEntry, ContactRequest, OutboxEmail } from "@/server/db/types";
import { AppError } from "@/server/errors";
import { syncConfirmedSubscriber } from "@/server/integrations/brevo";
import { devLinkIfLocal, sendEmail } from "@/server/integrations/email";
import { contactTypes } from "@/validation/schemas";
import { consumeToken, type Viewer } from "./accounts";
import { isModerator } from "./community";

/* ========================= Solicitudes de contacto ========================= */

export type ContactInput = Omit<ContactRequest, "id" | "status" | "createdAt">;

export async function createContactRequest(input: ContactInput): Promise<{ id: string; confirmationSent: boolean }> {
  const db = await getDb();
  const dup = await db.first(`SELECT 1 AS x FROM contact_requests WHERE email = ? AND message = ? AND createdAt > ?`, input.email, input.message, isoAgo(86_400_000));
  if (dup) throw new AppError("conflict", "Ya recibimos esta misma solicitud. Te responderemos a la brevedad.");
  const id = uuid();
  await db.run(
    `INSERT INTO contact_requests (id, name, organization, email, type, message, budget, contactPreference, reference, status, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?)`,
    id,
    input.name,
    input.organization,
    input.email,
    input.type,
    input.message,
    input.budget,
    input.contactPreference,
    input.reference,
    nowIso(),
  );

  const typeLabel = contactTypes.find((t) => t.value === input.type)?.label ?? input.type;
  // Notificación interna (si hay casilla configurada) y confirmación a quien escribe.
  const jobs: Promise<unknown>[] = [];
  if (serverEnv.email.contactInbox) {
    jobs.push(
      sendEmail({
        to: serverEnv.email.contactInbox,
        replyTo: input.email,
        subject: `Nueva solicitud: ${typeLabel} · ${input.name}`,
        text: [
          `Tipo: ${typeLabel}`,
          `Nombre: ${input.name}`,
          `Organización: ${input.organization ?? "—"}`,
          `Correo: ${input.email}`,
          `Preferencia de contacto: ${input.contactPreference}`,
          `Presupuesto estimado: ${input.budget ?? "—"}`,
          `Referencia: ${input.reference ?? "—"}`,
          "",
          input.message,
          "",
          `Gestionar: ${site.url}/admin/solicitudes`,
        ].join("\n"),
      }),
    );
  }
  // En modo previo al lanzamiento Resend solo entrega al dueño de la cuenta: no se envía copia a quien escribe.
  const sendConfirmation = !serverEnv.email.prelaunch;
  if (sendConfirmation) jobs.push(
    sendEmail({
      to: input.email,
      subject: "Recibimos tu solicitud · Datos con Datos",
      text: `Hola ${input.name}:\n\nGracias por escribir. Recibimos tu solicitud de ${typeLabel.toLowerCase()} y la revisaremos personalmente. Normalmente respondemos dentro de dos días hábiles.\n\nResumen de lo que enviaste:\n\n${input.message}\n\n— Datos con Datos`,
    }),
  );
  const results = await Promise.allSettled(jobs);
  for (const r of results) if (r.status === "rejected") console.error("[contacto] Falló un correo:", r.reason);
  const confirmationSent = sendConfirmation && results[results.length - 1]?.status === "fulfilled";
  return { id, confirmationSent };
}

export async function listContactRequests(viewer: Viewer | null): Promise<ContactRequest[]> {
  if (viewer?.user.role !== "admin") throw new AppError("forbidden", "Solo administración puede ver las solicitudes.");
  const db = await getDb();
  return db.all<ContactRequest>(`SELECT * FROM contact_requests ORDER BY createdAt DESC`);
}

export async function setContactStatus(viewer: Viewer | null, id: string, status: ContactRequest["status"]): Promise<void> {
  if (viewer?.user.role !== "admin") throw new AppError("forbidden", "Solo administración puede gestionar solicitudes.");
  const db = await getDb();
  const res = await db.run(`UPDATE contact_requests SET status = ? WHERE id = ?`, status, id);
  if (res.changes !== 1) throw new AppError("not_found", "Solicitud no encontrada.");
}

/* ================================ Boletín ================================ */

export const NEWSLETTER_CONSENT =
  "Acepto recibir el boletín de Datos con Datos por correo. Puedo darme de baja en cualquier momento desde el enlace incluido en cada envío.";

/**
 * Doble confirmación (double opt-in) gestionada por el sitio: el correo queda
 * "pendiente" hasta que la persona confirma desde el enlace. Solo los
 * confirmados se sincronizan con Brevo, si está configurado.
 */
export async function subscribe(email: string, source: string): Promise<{ devLink?: string; already?: boolean }> {
  if (serverEnv.email.prelaunch) throw new AppError("unavailable", "El boletín abre próximamente.");
  const db = await getDb();
  const existing = await db.first<{ id: string; status: string }>(`SELECT id, status FROM subscribers WHERE email = ?`, email);
  if (existing?.status === "confirmed") return { already: true };
  if (existing) {
    const recent = await db.first<{ n: number }>(
      `SELECT COUNT(*) AS n FROM tokens WHERE purpose = 'newsletter_confirm' AND subject = ? AND createdAt > ?`,
      existing.id,
      isoAgo(3_600_000),
    );
    if (Number(recent?.n ?? 0) >= 3) throw new AppError("rate_limited", "Ya enviamos varios correos de confirmación. Revisa tu bandeja.");
  }
  const confirmToken = createToken();
  const unsubscribeToken = createToken();
  const id = existing?.id ?? uuid();
  const now = nowIso();
  await db.batch([
    {
      sql: `INSERT INTO subscribers (id, email, status, unsubscribeTokenHash, consentText, consentAt, confirmedAt, unsubscribedAt, source)
            VALUES (?, ?, 'pending', ?, ?, ?, NULL, NULL, ?)
            ON CONFLICT(email) DO UPDATE SET status = 'pending', unsubscribeTokenHash = excluded.unsubscribeTokenHash,
              consentText = excluded.consentText, consentAt = excluded.consentAt, unsubscribedAt = NULL, source = excluded.source`,
      params: [id, email, await sha256(unsubscribeToken), NEWSLETTER_CONSENT, now, source],
    },
    {
      sql: `INSERT INTO tokens (id, purpose, subject, expiresAt, usedAt, createdAt) VALUES (?, 'newsletter_confirm', ?, ?, NULL, ?)`,
      params: [await sha256(confirmToken), id, new Date(Date.now() + 7 * 86_400_000).toISOString(), now],
    },
  ]);

  const confirmLink = `${site.url}/boletin/confirmar?token=${encodeURIComponent(confirmToken)}`;
  const unsubscribeLink = `${site.url}/boletin/baja?token=${encodeURIComponent(unsubscribeToken)}`;
  const result = await sendEmail({
    to: email,
    subject: "Confirma tu suscripción · Datos con Datos",
    text: `Para empezar a recibir el boletín de Datos con Datos, confirma tu suscripción:\n\n${confirmLink}\n\nSi no fuiste tú, ignora este mensaje y no recibirás nada.\n\nDarte de baja en cualquier momento: ${unsubscribeLink}`,
  });
  return { devLink: devLinkIfLocal(result, confirmLink) };
}

export async function confirmSubscription(token: string): Promise<{ email: string }> {
  const db = await getDb();
  const subscriberId = await consumeToken(db, "newsletter_confirm", token).catch(() => {
    throw new AppError("validation", "El enlace no es válido o expiró. Vuelve a suscribirte para recibir uno nuevo.");
  });
  await db.run(`UPDATE subscribers SET status = 'confirmed', confirmedAt = ? WHERE id = ?`, nowIso(), subscriberId);
  const row = await db.first<{ email: string }>(`SELECT email FROM subscribers WHERE id = ?`, subscriberId);
  if (!row) throw new AppError("not_found", "Suscripción no encontrada.");
  if (integrations.brevo) {
    await syncConfirmedSubscriber(row.email).catch((err) => console.error("[brevo] Sincronización fallida:", err));
  }
  return { email: row.email };
}

export async function unsubscribe(token: string): Promise<void> {
  const db = await getDb();
  const res = await db.run(`UPDATE subscribers SET status = 'unsubscribed', unsubscribedAt = ? WHERE unsubscribeTokenHash = ?`, nowIso(), await sha256(token));
  if (res.changes !== 1) throw new AppError("validation", "El enlace de baja no es válido.");
}

/* ============================== Métricas admin ============================== */

export async function adminMetrics(viewer: Viewer | null) {
  if (!viewer || !isModerator(viewer)) throw new AppError("forbidden", "No tienes permisos.");
  const db = await getDb();
  const since30 = isoAgo(30 * 86_400_000);
  const now = nowIso();
  const m = await db.first<Record<string, number>>(
    `SELECT
       (SELECT COUNT(*) FROM users WHERE isDemo = 0) AS members,
       (SELECT COUNT(*) FROM users WHERE isDemo = 0 AND createdAt > ?1) AS newMembers30,
       (SELECT COUNT(*) FROM threads WHERE kind = 'discussion' AND moderation = 'published') AS discussions,
       (SELECT COUNT(*) FROM threads WHERE kind = 'proposal' AND moderation = 'published') AS proposals,
       (SELECT COUNT(*) FROM comments WHERE createdAt > ?1) AS comments30,
       (SELECT COUNT(*) FROM threads WHERE moderation = 'pending') + (SELECT COUNT(*) FROM comments WHERE moderation = 'pending') AS pending,
       (SELECT COUNT(*) FROM reports WHERE status = 'open') AS openReports,
       (SELECT COUNT(*) FROM contact_requests WHERE status = 'new') AS newRequests,
       (SELECT COUNT(*) FROM contact_requests WHERE createdAt > ?1) AS requests30,
       (SELECT COUNT(*) FROM subscribers WHERE status = 'confirmed') AS subscribers,
       (SELECT COUNT(*) FROM subscribers WHERE status = 'pending') AS pendingSubscribers,
       (SELECT COUNT(*) FROM events WHERE status = 'published' AND endsAt > ?2) AS upcomingEvents,
       (SELECT COUNT(*) FROM registrations WHERE status = 'confirmed') AS registrations`,
    since30,
    now,
  );
  const [outbox, auditLog] = await Promise.all([
    db.all<OutboxEmail>(`SELECT * FROM outbox ORDER BY createdAt DESC LIMIT 15`),
    db.all<AuditEntry>(`SELECT * FROM audit ORDER BY createdAt DESC LIMIT 15`),
  ]);
  const n = (k: string) => Number(m?.[k] ?? 0);
  return {
    members: n("members"),
    newMembers30: n("newMembers30"),
    discussions: n("discussions"),
    proposals: n("proposals"),
    comments30: n("comments30"),
    pending: n("pending"),
    openReports: n("openReports"),
    newRequests: n("newRequests"),
    requests30: n("requests30"),
    subscribers: n("subscribers"),
    pendingSubscribers: n("pendingSubscribers"),
    upcomingEvents: n("upcomingEvents"),
    registrations: n("registrations"),
    outbox,
    auditLog,
  };
}

export async function listMembers(viewer: Viewer | null) {
  if (viewer?.user.role !== "admin") throw new AppError("forbidden", "Solo administración puede gestionar miembros.");
  const db = await getDb();
  const rows = await db.all<{
    id: string;
    email: string;
    role: "member" | "moderator" | "admin";
    status: "active" | "suspended";
    emailVerifiedAt: string | null;
    trustLevel: number;
    createdAt: string;
    isDemo: number;
    handle: string | null;
    displayName: string | null;
  }>(`SELECT u.*, p.handle, p.displayName FROM users u LEFT JOIN profiles p ON p.userId = u.id ORDER BY u.createdAt DESC`);
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    role: r.role,
    status: r.status,
    verified: Boolean(r.emailVerifiedAt),
    trustLevel: r.trustLevel,
    createdAt: r.createdAt,
    handle: r.handle ?? "",
    displayName: r.displayName ?? "",
    isDemo: bool(r.isDemo),
  }));
}

export async function updateMember(
  viewer: Viewer | null,
  userId: string,
  patch: { role?: "member" | "moderator" | "admin"; status?: "active" | "suspended" },
): Promise<void> {
  if (viewer?.user.role !== "admin") throw new AppError("forbidden", "Solo administración puede gestionar miembros.");
  if (userId === viewer.user.id) throw new AppError("forbidden", "No puedes cambiar tu propio rol o estado.");
  const db = await getDb();
  if (!(await db.first(`SELECT 1 AS x FROM users WHERE id = ?`, userId))) throw new AppError("not_found", "Miembro no encontrado.");
  const statements = [];
  if (patch.role) {
    statements.push({
      sql: `UPDATE users SET role = ?, trustLevel = CASE WHEN ? <> 'member' THEN 1 ELSE trustLevel END WHERE id = ?`,
      params: [patch.role, patch.role, userId],
    });
  }
  if (patch.status) {
    statements.push({ sql: `UPDATE users SET status = ? WHERE id = ?`, params: [patch.status, userId] });
    if (patch.status === "suspended") statements.push({ sql: `DELETE FROM sessions WHERE userId = ?`, params: [userId] });
  }
  statements.push({
    sql: `INSERT INTO audit (id, actorId, action, targetType, targetId, note, createdAt) VALUES (?, ?, ?, 'user', ?, NULL, ?)`,
    params: [uuid(), viewer.user.id, `member.${patch.role ? `role.${patch.role}` : `status.${patch.status}`}`, userId, nowIso()],
  });
  await db.batch(statements);
}
