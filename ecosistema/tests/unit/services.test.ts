import { DatabaseSync } from "node:sqlite";
import { beforeAll, describe, expect, it } from "vitest";
import { nodeSqliteAdapter, type SqlDb } from "@/server/db/sql";

process.env.SEED_DEMO = "false";
process.env.ADMIN_EMAILS = "admin@example.com";

const dbModule = await import("@/server/db");
const accounts = await import("@/server/services/accounts");
const community = await import("@/server/services/community");
const events = await import("@/server/services/events");
const leads = await import("@/server/services/leads");
const crypto = await import("@/server/auth/crypto");
const antispam = await import("@/server/antispam");
const { zonedTimeToUtc } = await import("@/lib/dates");

type Viewer = NonNullable<Awaited<ReturnType<typeof accounts.viewerFromSessionToken>>>;

let db: SqlDb;

beforeAll(async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  dbModule.__setDbForTests(nodeSqliteAdapter(sqlite));
  db = await dbModule.getDb(); // aplica el esquema completo (mismas migraciones que en D1)
});

const lastMailToken = async (to: string, path: string) => {
  const mail = await db.first<{ body: string }>(`SELECT body FROM outbox WHERE recipient = ? ORDER BY createdAt DESC, rowid DESC LIMIT 1`, to);
  const m = mail!.body.match(new RegExp(`${path}\\?token=([^\\s&]+)`));
  return decodeURIComponent(m![1]!);
};

let n = 0;
/** Registra una cuenta y entra con el enlace del correo (como haría una persona). */
async function member(email?: string): Promise<Viewer> {
  n += 1;
  const mail = email ?? `p${n}@example.com`;
  await accounts.registerAccount({ displayName: `Persona ${n}`, handle: `persona-${n}`, email: mail });
  const userId = await accounts.consumeLoginLink(await lastMailToken(mail, "/cuenta/acceder"));
  const { token } = await accounts.createSession(userId);
  return (await accounts.viewerFromSessionToken(token))!;
}

const setUser = (id: string, patch: string, ...params: (string | number)[]) => db.run(`UPDATE users SET ${patch} WHERE id = ?`, ...params, id);
const trusted = async (v: Viewer): Promise<Viewer> => {
  await setUser(v.user.id, "trustLevel = 1");
  return { ...v, user: { ...v.user, trustLevel: 1 } };
};

const thread = { title: "¿Cómo priorizar reglas de calidad?", body: "Contexto suficiente para que la consulta tenga al menos treinta caracteres.", categorySlug: "data-quality", tags: ["calidad"] };

describe("acceso por enlace", () => {
  it("los tokens son aleatorios y se almacenan solo como hash", async () => {
    const a = crypto.createToken();
    expect(a).not.toBe(crypto.createToken());
    expect(a.length).toBeGreaterThanOrEqual(43);
    expect(await crypto.sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("registrar no inicia sesión; el enlace confirma el correo y es de un solo uso", async () => {
    await accounts.registerAccount({ displayName: "Ana", handle: "ana", email: "ana@example.com" });
    const user = await db.first<{ id: string; emailVerifiedAt: string | null }>(`SELECT id, emailVerifiedAt FROM users WHERE email = 'ana@example.com'`);
    expect(user!.emailVerifiedAt).toBeNull();
    const token = await lastMailToken("ana@example.com", "/cuenta/acceder");
    expect(await db.first(`SELECT 1 AS x FROM tokens WHERE id = ?`, token)).toBeNull(); // nunca en claro
    expect(await accounts.consumeLoginLink(token)).toBe(user!.id);
    expect((await db.first<{ v: string }>(`SELECT emailVerifiedAt AS v FROM users WHERE id = ?`, user!.id))!.v).not.toBeNull();
    await expect(accounts.consumeLoginLink(token)).rejects.toThrow("no es válido");
  });

  it("un nuevo enlace invalida el anterior", async () => {
    await member("doble@example.com");
    await accounts.requestLoginLink("doble@example.com");
    const first = await lastMailToken("doble@example.com", "/cuenta/acceder");
    await accounts.requestLoginLink("doble@example.com");
    await expect(accounts.consumeLoginLink(first)).rejects.toThrow("no es válido");
  });

  it("solicitar enlace no revela si el correo existe ni envía a cuentas inexistentes", async () => {
    const before = await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM outbox`);
    await expect(accounts.requestLoginLink("noexiste@example.com")).resolves.toEqual({});
    const after = await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM outbox`);
    expect(after!.n).toBe(before!.n);
  });

  it("correo y usuario duplicados se rechazan", async () => {
    await member("dup@example.com");
    await expect(accounts.registerAccount({ displayName: "Otra", handle: "otra-dup", email: "dup@example.com" })).rejects.toThrow("Ya existe una cuenta");
    await expect(accounts.registerAccount({ displayName: "Otra", handle: "ana", email: "nueva@example.com" })).rejects.toThrow("nombre de usuario");
  });

  it("cerrar sesión invalida el token; ADMIN_EMAILS asigna administración", async () => {
    const admin = await member("admin@example.com");
    expect(admin.user.role).toBe("admin");
    const { token } = await accounts.createSession(admin.user.id);
    await accounts.destroySession(token);
    expect(await accounts.viewerFromSessionToken(token)).toBeNull();
  });

  it("quien se agrega a ADMIN_EMAILS después de registrarse recibe el rol al entrar", async () => {
    const v = await member("tarde@example.com");
    expect(v.user.role).toBe("member");
    const previous = process.env.ADMIN_EMAILS;
    process.env.ADMIN_EMAILS = `${previous},Tarde@Example.com`;
    try {
      await accounts.requestLoginLink("tarde@example.com");
      const userId = await accounts.consumeLoginLink(await lastMailToken("tarde@example.com", "/cuenta/acceder"));
      const { token } = await accounts.createSession(userId);
      expect((await accounts.viewerFromSessionToken(token))!.user.role).toBe("admin");
    } finally {
      process.env.ADMIN_EMAILS = previous;
    }
    // Un miembro que no está en la lista no cambia de rol al entrar.
    await accounts.requestLoginLink("doble@example.com");
    const otherId = await accounts.consumeLoginLink(await lastMailToken("doble@example.com", "/cuenta/acceder"));
    expect((await db.first<{ role: string }>(`SELECT role FROM users WHERE id = ?`, otherId))!.role).toBe("member");
  });

  it("una cuenta suspendida no puede entrar", async () => {
    const v = await member("susp@example.com");
    await setUser(v.user.id, "status = 'suspended'");
    await accounts.requestLoginLink("susp@example.com").catch(() => undefined);
    const anyToken = await db.first(`SELECT 1 AS x FROM tokens WHERE subject = ? AND usedAt IS NULL`, v.user.id);
    expect(anyToken).toBeNull();
  });
});

describe("modo previo al lanzamiento (remitente @resend.dev)", () => {
  it("solo ADMIN_EMAILS puede registrarse; boletín en pausa; contacto sin copia al remitente", async () => {
    process.env.EMAIL_FROM = "Datos con Datos <onboarding@resend.dev>";
    try {
      const before = await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM users`);
      await expect(accounts.registerAccount({ displayName: "Visita", handle: "visita-pre", email: "visita@example.com" })).rejects.toThrow("abre próximamente");
      expect((await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM users`))!.n).toBe(before!.n);
      await expect(leads.subscribe("lectora@example.com", "test")).rejects.toThrow("próximamente");
      const sentBefore = await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM outbox WHERE recipient = 'consulta@example.com'`);
      const { confirmationSent } = await leads.createContactRequest({
        name: "Consulta",
        organization: null,
        email: "consulta@example.com",
        type: "general",
        message: "Mensaje de prueba en modo previo al lanzamiento.",
        budget: null,
        contactPreference: "correo",
        reference: null,
      });
      expect(confirmationSent).toBe(false);
      expect((await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM outbox WHERE recipient = 'consulta@example.com'`))!.n).toBe(sentBefore!.n);
      // La persona administradora sí puede crear su cuenta.
      process.env.ADMIN_EMAILS = "admin@example.com,admin-pre@example.com";
      await expect(accounts.registerAccount({ displayName: "Admin Pre", handle: "admin-pre", email: "admin-pre@example.com" })).resolves.toBeTruthy();
    } finally {
      delete process.env.EMAIL_FROM;
      process.env.ADMIN_EMAILS = "admin@example.com";
    }
  });

  it("con remitente de dominio propio el registro está abierto", async () => {
    process.env.EMAIL_FROM = "Datos con Datos <hola@datoscondatos.cl>";
    try {
      await expect(accounts.registerAccount({ displayName: "Abierta", handle: "abierta", email: "abierta@example.com" })).resolves.toBeTruthy();
    } finally {
      delete process.env.EMAIL_FROM;
    }
  });
});

describe("comunidad: publicación y moderación", () => {
  it("exige sesión y correo verificado para publicar", async () => {
    await expect(community.createThread(null, "discussion", thread)).rejects.toThrow("Inicia sesión");
    const v = await member();
    const unverified = { ...v, user: { ...v.user, emailVerifiedAt: null } };
    await expect(community.createThread(unverified, "discussion", thread)).rejects.toThrow("Confirma tu correo");
  });

  it("la primera publicación de una cuenta nueva queda pendiente e invisible para otros", async () => {
    const author = await member();
    const other = await member();
    const { id, moderation } = await community.createThread(author, "discussion", thread);
    expect(moderation).toBe("pending");
    expect(await community.getThread(id, null)).toBeNull();
    expect(await community.getThread(id, other)).toBeNull();
    expect(await community.getThread(id, author)).not.toBeNull();
    expect((await community.listOwnUnpublished(author, "discussion")).map((t) => t.id)).toContain(id);
  });

  it("aprobar publica y vuelve confiable al autor; un miembro no puede moderar", async () => {
    const author = await member();
    const mod = await member();
    await setUser(mod.user.id, "role = 'moderator'");
    const modViewer: Viewer = { ...mod, user: { ...mod.user, role: "moderator" } };
    const { id } = await community.createThread(author, "discussion", { ...thread, title: "Consulta para aprobar en pruebas" });
    await expect(community.moderateThread(author, id, "approve")).rejects.toThrow("permisos");
    await community.moderateThread(modViewer, id, "approve");
    expect((await community.getThread(id, null))?.moderation).toBe("published");
    expect((await db.first<{ t: number }>(`SELECT trustLevel AS t FROM users WHERE id = ?`, author.user.id))!.t).toBe(1);
    expect(await db.first(`SELECT 1 AS x FROM audit WHERE action = 'thread.approve' AND targetId = ?`, id)).not.toBeNull();
  });

  it("cuentas nuevas: más de 2 enlaces se rechaza; 1 enlace pasa a revisión", async () => {
    const v = await member();
    await expect(community.createThread(v, "discussion", { ...thread, body: `${thread.body} https://a.com https://b.com https://c.com` })).rejects.toThrow("hasta 2 enlaces");
    expect(antispam.assessContent("ver https://a.com", 0).verdict).toBe("review");
    expect(antispam.assessContent("ver https://a.com", 1).verdict).toBe("ok");
  });

  it("límite de publicaciones por hora y títulos duplicados", async () => {
    const v = await member();
    await community.createThread(v, "discussion", { ...thread, title: "Primera consulta de la hora" });
    await expect(community.createThread(v, "discussion", { ...thread, title: "Primera consulta de la hora" })).rejects.toThrow("mismo título");
    await community.createThread(v, "discussion", { ...thread, title: "Segunda consulta de la hora" });
    await expect(community.createThread(v, "discussion", { ...thread, title: "Tercera consulta de la hora" })).rejects.toThrow("por hora");
  });

  it("listado: filtros por categoría, etiqueta, texto sin tildes y sin respuesta", async () => {
    const author = await trusted(await member());
    const { id } = await community.createThread(author, "discussion", { ...thread, title: "Linaje en equipos pequeños", tags: ["linaje"], categorySlug: "data-management" });
    expect((await community.listThreads({ kind: "discussion", category: "data-management" }, null)).map((t) => t.id)).toContain(id);
    expect((await community.listThreads({ kind: "discussion", tag: "linaje" }, null)).map((t) => t.id)).toEqual([id]);
    expect((await community.listThreads({ kind: "discussion", q: "PEQUENOS" }, null)).map((t) => t.id)).toEqual([id]);
    expect((await community.listThreads({ kind: "discussion", status: "unanswered" }, null)).map((t) => t.id)).toContain(id);
    expect((await community.popularTags()).some((t) => t.tag === "linaje")).toBe(true);
  });

  it("comentario abre la discusión; solo autor/moderación marca la solución", async () => {
    const author = await trusted(await member());
    const helper = await member();
    const { id } = await community.createThread(author, "discussion", { ...thread, title: "Consulta con solución" });
    const { id: commentId } = await community.addComment(helper, id, "Esta es una respuesta útil.");
    expect((await community.getThread(id, null))!.status).toBe("discussion");
    await expect(community.setSolution(helper, id, commentId)).rejects.toThrow("Solo quien publicó");
    await community.setSolution(author, id, commentId);
    const t = (await community.getThread(id, null))!;
    expect(t.status).toBe("resolved");
    expect(t.comments[0]!.isSolution).toBe(true);
    const profile = (await community.getMember(helper.profile.handle, null))!;
    expect(profile.solutionsCount).toBe(1);
  });

  it("votos: alterna, cuenta y no permite votar lo propio", async () => {
    const author = await trusted(await member());
    const { id } = await community.createThread(author, "proposal", { ...thread, title: "Propuesta votable", proposalType: "recurso" });
    const voter = await member();
    expect(await community.toggleVote(voter, id)).toEqual({ voted: true, count: 1 });
    expect((await community.getThread(id, voter))!.viewerVoted).toBe(true);
    expect(await community.toggleVote(voter, id)).toEqual({ voted: false, count: 0 });
    await expect(community.toggleVote(author, id)).rejects.toThrow("propia");
  });

  it(`${community.AUTO_HIDE_REPORTS} reportes de personas distintas ocultan preventivamente`, async () => {
    const author = await trusted(await member());
    const { id } = await community.createThread(author, "discussion", { ...thread, title: "Contenido que será reportado" });
    const reporters = [await member(), await member(), await member()];
    const r1 = await community.reportContent(reporters[0]!, { targetType: "thread", targetId: id, reason: "spam", details: "" });
    expect(r1.autoHidden).toBe(false);
    await expect(community.reportContent(reporters[0]!, { targetType: "thread", targetId: id, reason: "spam", details: "" })).rejects.toThrow("Ya reportaste");
    await community.reportContent(reporters[1]!, { targetType: "thread", targetId: id, reason: "spam", details: "" });
    const r3 = await community.reportContent(reporters[2]!, { targetType: "thread", targetId: id, reason: "abuso", details: "" });
    expect(r3.autoHidden).toBe(true);
    expect(await community.getThread(id, null)).toBeNull();
  });
});

describe("eventos", () => {
  it("respeta cupos de forma atómica y permite cancelar", async () => {
    const admin = (await accounts.viewerFromSessionToken(
      (await accounts.createSession((await db.first<{ id: string }>(`SELECT id FROM users WHERE role = 'admin'`))!.id)).token,
    ))!;
    const date = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    const { slug } = await events.createEvent(admin, {
      title: "Evento con un cupo",
      summary: "Resumen suficientemente largo del evento.",
      description: "Descripción suficientemente larga del evento.",
      format: "charla",
      modality: "online",
      date,
      time: "19:00",
      durationMinutes: 60,
      timezone: "America/Santiago",
      location: null,
      organizer: "Comunidad",
      capacity: 1,
    });
    const e = (await events.getEvent(slug, null))!;
    const a = await member();
    const b = await member();
    // Inscripciones simultáneas: solo una puede obtener el único cupo.
    const results = await Promise.allSettled([events.registerForEvent(a, e.id), events.registerForEvent(b, e.id)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const winner = results[0]!.status === "fulfilled" ? a : b;
    const loser = winner === a ? b : a;
    await events.cancelRegistration(winner, e.id);
    await events.registerForEvent(loser, e.id);
    expect((await events.getEvent(slug, loser))!.viewerRegistered).toBe(true);
    expect((await events.getEvent(slug, null))!.spotsLeft).toBe(0);
    await expect(events.createEvent(a, {} as Parameters<typeof events.createEvent>[1])).rejects.toThrow("moderación");
  });

  it("convierte hora local de una zona IANA a UTC", () => {
    expect(zonedTimeToUtc("2026-01-15", "19:00", "America/Santiago").toISOString()).toBe("2026-01-15T22:00:00.000Z");
    expect(zonedTimeToUtc("2026-07-15", "19:00", "America/Santiago").toISOString()).toBe("2026-07-15T23:00:00.000Z");
    expect(() => zonedTimeToUtc("2026-07-15", "19:00", "Mars/Base")).toThrow();
  });
});

describe("boletín, contacto y límites", () => {
  it("doble confirmación y baja", async () => {
    await leads.subscribe("lector@example.com", "test");
    expect((await db.first<{ s: string }>(`SELECT status AS s FROM subscribers WHERE email = 'lector@example.com'`))!.s).toBe("pending");
    const mail = (await db.first<{ body: string }>(`SELECT body FROM outbox WHERE recipient = 'lector@example.com' ORDER BY rowid DESC LIMIT 1`))!.body;
    const confirm = decodeURIComponent(mail.match(/confirmar\?token=([^\s]+)/)![1]!);
    const baja = decodeURIComponent(mail.match(/baja\?token=([^\s]+)/)![1]!);
    await leads.confirmSubscription(confirm);
    expect((await leads.subscribe("lector@example.com", "test")).already).toBe(true);
    await leads.unsubscribe(baja);
    expect((await db.first<{ s: string }>(`SELECT status AS s FROM subscribers WHERE email = 'lector@example.com'`))!.s).toBe("unsubscribed");
  });

  it("solicitudes: se registran, se rechazan duplicadas y solo administración las lista", async () => {
    const input = {
      name: "Cliente",
      organization: null,
      email: "cliente@example.com",
      type: "diagnostico" as const,
      message: "Necesitamos un diagnóstico de madurez.",
      budget: null,
      contactPreference: "correo" as const,
      reference: null,
    };
    await leads.createContactRequest(input);
    await expect(leads.createContactRequest(input)).rejects.toThrow("misma solicitud");
    const m = await member();
    await expect(leads.listContactRequests(m)).rejects.toThrow("administración");
  });

  it("el límite de frecuencia persistente bloquea al superar el máximo", async () => {
    await antispam.rateLimit("test:ip", 2, 60_000);
    await antispam.rateLimit("test:ip", 2, 60_000);
    await expect(antispam.rateLimit("test:ip", 2, 60_000)).rejects.toThrow("demasiados intentos");
  });

  it("métricas de administración", async () => {
    const admin = (await accounts.viewerFromSessionToken(
      (await accounts.createSession((await db.first<{ id: string }>(`SELECT id FROM users WHERE role = 'admin'`))!.id)).token,
    ))!;
    const m = await leads.adminMetrics(admin);
    expect(m.members).toBeGreaterThan(5);
    expect(m.newRequests).toBe(2); // la del modo previo al lanzamiento + la de "solicitudes"
    expect(m.outbox.length).toBeGreaterThan(0);
  });
});
