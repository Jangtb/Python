import "server-only";
import { site } from "@/config/site";
import { serverEnv } from "@/config/env";
import { createToken, sha256, uuid } from "@/server/auth/crypto";
import { bool, getDb, json, nowIso, type SqlDb } from "@/server/db";
import type { Profile, ProfileLink, TokenPurpose, User } from "@/server/db/types";
import { AppError } from "@/server/errors";
import { devLinkIfLocal, sendEmail } from "@/server/integrations/email";

/**
 * Cuentas sin contraseña: el acceso es un enlace de un solo uso enviado al
 * correo. Usarlo demuestra el control de la casilla (verifica el correo) e
 * inicia una sesión. Evita almacenar contraseñas y el costo de CPU de
 * hashearlas, que excede los límites del plan gratuito de Workers.
 */

export const SESSION_TTL_MS = 30 * 86_400_000;
const LOGIN_TTL_MS = 30 * 60_000;
const REGISTER_TTL_MS = 48 * 3_600_000;

export interface Viewer {
  user: User;
  profile: Profile;
}

export type UserRow = Omit<User, "isDemo" | "trustLevel"> & { isDemo: number; trustLevel: number };
export type ProfileRow = Omit<Profile, "interests" | "links"> & { interests: string; links: string };

export function mapUser(r: UserRow): User {
  return { ...r, trustLevel: r.trustLevel === 1 ? 1 : 0, isDemo: bool(r.isDemo) };
}

export function mapProfile(r: ProfileRow): Profile {
  return { ...r, interests: json<string[]>(r.interests, []), links: json<ProfileLink[]>(r.links, []) };
}

async function issueToken(db: SqlDb, purpose: TokenPurpose, subject: string, ttlMs: number): Promise<string> {
  const token = createToken();
  const now = Date.now();
  await db.batch([
    // Invalida enlaces anteriores del mismo tipo y limpia los vencidos.
    { sql: `UPDATE tokens SET usedAt = ? WHERE purpose = ? AND subject = ? AND usedAt IS NULL`, params: [new Date(now).toISOString(), purpose, subject] },
    { sql: `DELETE FROM tokens WHERE expiresAt < ?`, params: [new Date(now - 7 * 86_400_000).toISOString()] },
    {
      sql: `INSERT INTO tokens (id, purpose, subject, expiresAt, usedAt, createdAt) VALUES (?, ?, ?, ?, NULL, ?)`,
      params: [await sha256(token), purpose, subject, new Date(now + ttlMs).toISOString(), new Date(now).toISOString()],
    },
  ]);
  return token;
}

/** Consume un token de forma atómica: solo una petición puede usarlo. */
export async function consumeToken(db: SqlDb, purpose: TokenPurpose, token: string): Promise<string> {
  const id = await sha256(token);
  const now = nowIso();
  const res = await db.run(`UPDATE tokens SET usedAt = ? WHERE id = ? AND purpose = ? AND usedAt IS NULL AND expiresAt > ?`, now, id, purpose, now);
  if (res.changes !== 1) throw new AppError("validation", "El enlace no es válido o ya fue usado. Solicita uno nuevo.");
  const row = await db.first<{ subject: string }>(`SELECT subject FROM tokens WHERE id = ?`, id);
  return row!.subject;
}

async function recentTokens(db: SqlDb, purpose: TokenPurpose, subject: string): Promise<number> {
  const row = await db.first<{ n: number }>(
    `SELECT COUNT(*) AS n FROM tokens WHERE purpose = ? AND subject = ? AND createdAt > ?`,
    purpose,
    subject,
    new Date(Date.now() - 3_600_000).toISOString(),
  );
  return row?.n ?? 0;
}

const loginLink = (token: string) => `${site.url}/cuenta/acceder?token=${encodeURIComponent(token)}`;

export interface RegisterInput {
  displayName: string;
  handle: string;
  email: string;
}

export async function registerAccount(input: RegisterInput): Promise<{ userId: string; devLink?: string }> {
  const isAdmin = serverEnv.adminEmails.includes(input.email);
  if (serverEnv.email.prelaunch && !isAdmin) {
    throw new AppError("unavailable", "El registro en la comunidad abre próximamente. Mientras tanto puedes leer las conversaciones y escribirnos desde Contacto.");
  }
  const db = await getDb();
  if (await db.first(`SELECT 1 AS x FROM users WHERE email = ?`, input.email)) {
    throw new AppError("conflict", "Ya existe una cuenta con ese correo. Ingresa con un enlace de acceso.", { email: "Este correo ya está registrado." });
  }
  if (await db.first(`SELECT 1 AS x FROM profiles WHERE handle = ?`, input.handle)) {
    throw new AppError("conflict", "Ese nombre de usuario ya está en uso.", { handle: "Ese nombre de usuario ya está en uso." });
  }
  const id = uuid();
  const now = nowIso();
  try {
    await db.batch([
      {
        sql: `INSERT INTO users (id, email, role, status, emailVerifiedAt, trustLevel, isDemo, createdAt) VALUES (?, ?, ?, 'active', NULL, ?, 0, ?)`,
        params: [id, input.email, isAdmin ? "admin" : "member", isAdmin ? 1 : 0, now],
      },
      { sql: `INSERT INTO profiles (userId, handle, displayName, updatedAt) VALUES (?, ?, ?, ?)`, params: [id, input.handle, input.displayName, now] },
    ]);
  } catch {
    // Carrera con otro registro simultáneo (restricción UNIQUE).
    throw new AppError("conflict", "Ese correo o nombre de usuario acaba de ser registrado. Prueba con otro.");
  }
  const token = await issueToken(db, "login", id, REGISTER_TTL_MS);
  const link = loginLink(token);
  let result;
  try {
    result = await sendEmail({
      to: input.email,
      subject: "Activa tu cuenta · Comunidad de Datos",
      text: `Hola ${input.displayName}:\n\nPara confirmar tu correo y entrar a la Comunidad de Datos, abre este enlace (válido por 48 horas):\n\n${link}\n\nSi no creaste esta cuenta, ignora este mensaje.`,
    });
  } catch (error) {
    // Sin el correo no hay forma de entrar: no dejar una cuenta a medias.
    await db.batch([
      { sql: `DELETE FROM tokens WHERE subject = ?`, params: [id] },
      { sql: `DELETE FROM profiles WHERE userId = ?`, params: [id] },
      { sql: `DELETE FROM users WHERE id = ?`, params: [id] },
    ]);
    console.error("[accounts] No se pudo enviar el correo de registro:", error);
    throw new AppError("unavailable", "No pudimos enviarte el correo de activación. Inténtalo nuevamente en unos minutos.");
  }
  return { userId: id, devLink: devLinkIfLocal(result, link) };
}

/** Envía un enlace de acceso. La respuesta es idéntica exista o no la cuenta (evita enumerar correos). */
export async function requestLoginLink(email: string): Promise<{ devLink?: string }> {
  const db = await getDb();
  const user = await db.first<{ id: string; status: string; isDemo: number }>(`SELECT id, status, isDemo FROM users WHERE email = ?`, email);
  if (!user || user.status !== "active" || bool(user.isDemo)) return {};
  if ((await recentTokens(db, "login", user.id)) >= 5) {
    throw new AppError("rate_limited", "Ya enviamos varios enlaces en la última hora. Revisa tu bandeja de entrada.");
  }
  const token = await issueToken(db, "login", user.id, LOGIN_TTL_MS);
  const link = loginLink(token);
  const result = await sendEmail({
    to: email,
    subject: "Tu enlace de acceso · Datos con Datos",
    text: `Usa este enlace para entrar (válido por 30 minutos y por una sola vez):\n\n${link}\n\nSi no lo solicitaste, ignora este mensaje: nadie puede entrar sin acceso a tu correo.`,
  });
  return { devLink: devLinkIfLocal(result, link) };
}

/** Consume el enlace, confirma el correo y devuelve el usuario para iniciar sesión. */
export async function consumeLoginLink(token: string): Promise<string> {
  const db = await getDb();
  const userId = await consumeToken(db, "login", token);
  const user = await db.first<{ status: string; email: string }>(`SELECT status, email FROM users WHERE id = ?`, userId);
  if (!user) throw new AppError("not_found", "Cuenta no encontrada.");
  if (user.status !== "active") throw new AppError("forbidden", "Esta cuenta está suspendida. Escríbenos si crees que es un error.");
  // Quien está en ADMIN_EMAILS recibe el rol al entrar, aunque haya creado la cuenta antes de configurarlo.
  // Entrar con el enlace demuestra el control del correo, así que es seguro hacerlo aquí.
  const isConfiguredAdmin = serverEnv.adminEmails.includes(user.email.toLowerCase());
  await db.run(
    `UPDATE users SET emailVerifiedAt = COALESCE(emailVerifiedAt, ?),
       role = CASE WHEN ? = 1 THEN 'admin' ELSE role END,
       trustLevel = CASE WHEN ? = 1 THEN 1 ELSE trustLevel END
     WHERE id = ?`,
    nowIso(),
    isConfiguredAdmin,
    isConfiguredAdmin,
    userId,
  );
  return userId;
}

export async function createSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const db = await getDb();
  const token = createToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.batch([
    { sql: `DELETE FROM sessions WHERE expiresAt < ?`, params: [nowIso()] },
    { sql: `INSERT INTO sessions (id, userId, createdAt, expiresAt) VALUES (?, ?, ?, ?)`, params: [await sha256(token), userId, nowIso(), expiresAt.toISOString()] },
  ]);
  return { token, expiresAt };
}

export async function destroySession(token: string): Promise<void> {
  const db = await getDb();
  await db.run(`DELETE FROM sessions WHERE id = ?`, await sha256(token));
}

export async function viewerFromSessionToken(token: string | undefined): Promise<Viewer | null> {
  if (!token) return null;
  const db = await getDb();
  const row = await db.first<UserRow & Omit<ProfileRow, "userId">>(
    `SELECT u.id, u.email, u.role, u.status, u.emailVerifiedAt, u.trustLevel, u.isDemo, u.createdAt,
            p.handle, p.displayName, p.bio, p.specialty, p.interests, p.organization, p.links, p.updatedAt
       FROM sessions s JOIN users u ON u.id = s.userId JOIN profiles p ON p.userId = u.id
      WHERE s.id = ? AND s.expiresAt > ? AND u.status = 'active'`,
    await sha256(token),
    nowIso(),
  );
  if (!row) return null;
  const { handle, displayName, bio, specialty, interests, organization, links, updatedAt, ...user } = row;
  return {
    user: mapUser(user),
    profile: mapProfile({ userId: user.id, handle, displayName, bio, specialty, interests, organization, links, updatedAt }),
  };
}

export interface ProfileInput {
  displayName: string;
  bio: string;
  specialty: string;
  interests: string[];
  organization: string | null;
  linkedin?: string;
  website?: string;
}

export async function updateProfile(userId: string, input: ProfileInput): Promise<void> {
  const db = await getDb();
  const links: ProfileLink[] = [
    ...(input.linkedin ? [{ label: "LinkedIn", url: input.linkedin }] : []),
    ...(input.website ? [{ label: "Sitio web", url: input.website }] : []),
  ];
  const res = await db.run(
    `UPDATE profiles SET displayName = ?, bio = ?, specialty = ?, interests = ?, organization = ?, links = ?, updatedAt = ? WHERE userId = ?`,
    input.displayName,
    input.bio,
    input.specialty,
    JSON.stringify(input.interests),
    input.organization,
    JSON.stringify(links),
    nowIso(),
    userId,
  );
  if (res.changes !== 1) throw new AppError("not_found", "Perfil no encontrado.");
}
