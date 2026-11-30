import "server-only";
import { site } from "@/config/site";
import { uuid } from "@/server/auth/crypto";
import { bool, getDb, nowIso } from "@/server/db";
import type { CommunityEvent } from "@/server/db/types";
import { AppError } from "@/server/errors";
import { sendEmail } from "@/server/integrations/email";
import { slugify } from "@/lib/text";
import { formatEventDate, zonedTimeToUtc } from "@/lib/dates";
import type { Viewer } from "./accounts";
import { isModerator } from "./community";

export interface EventView extends CommunityEvent {
  registeredCount: number;
  spotsLeft: number;
  viewerRegistered: boolean;
  isPast: boolean;
}

type EventRow = Omit<CommunityEvent, "isDemo"> & { isDemo: number; registeredCount: number; viewerRegistered: number };

const EVENT_SELECT = `
  SELECT e.*,
         (SELECT COUNT(*) FROM registrations r WHERE r.eventId = e.id AND r.status = 'confirmed') AS registeredCount,
         EXISTS (SELECT 1 FROM registrations r WHERE r.eventId = e.id AND r.userId = ? AND r.status = 'confirmed') AS viewerRegistered
    FROM events e`;

function toView(r: EventRow): EventView {
  const registered = Number(r.registeredCount);
  return {
    ...r,
    isDemo: bool(r.isDemo),
    registeredCount: registered,
    spotsLeft: Math.max(0, r.capacity - registered),
    viewerRegistered: bool(r.viewerRegistered),
    isPast: Date.parse(r.endsAt) < Date.now(),
  };
}

export async function listEvents(when: "upcoming" | "past", viewer: Viewer | null, limit?: number): Promise<EventView[]> {
  const db = await getDb();
  const cmp = when === "upcoming" ? ">=" : "<";
  const order = when === "upcoming" ? "ASC" : "DESC";
  const rows = await db.all<EventRow>(
    `${EVENT_SELECT} WHERE e.status <> 'draft' AND e.endsAt ${cmp} ? ORDER BY e.startsAt ${order}${limit ? ` LIMIT ${Math.floor(limit)}` : ""}`,
    viewer?.user.id ?? "",
    nowIso(),
  );
  return rows.map(toView);
}

export async function getEvent(slug: string, viewer: Viewer | null): Promise<EventView | null> {
  const db = await getDb();
  const row = await db.first<EventRow>(`${EVENT_SELECT} WHERE e.slug = ? AND e.status <> 'draft'`, viewer?.user.id ?? "", slug);
  return row ? toView(row) : null;
}

export async function registerForEvent(viewer: Viewer | null, eventId: string): Promise<void> {
  if (!viewer) throw new AppError("unauthenticated", "Inicia sesión para inscribirte.");
  if (!viewer.user.emailVerifiedAt) throw new AppError("unverified", "Confirma tu correo para inscribirte en eventos.");
  const db = await getDb();
  const event = await db.first<CommunityEvent>(`SELECT * FROM events WHERE id = ?`, eventId);
  if (!event || event.status !== "published") throw new AppError("not_found", "El evento no está disponible.");
  if (Date.parse(event.startsAt) < Date.now()) throw new AppError("forbidden", "La inscripción para este evento ya cerró.");
  const existing = await db.first<{ status: string }>(`SELECT status FROM registrations WHERE eventId = ? AND userId = ?`, eventId, viewer.user.id);
  if (existing?.status === "confirmed") throw new AppError("conflict", "Ya estás inscrito en este evento.");
  // Una sola sentencia: solo inscribe si quedan cupos (sin condición de carrera).
  const res = await db.run(
    `INSERT INTO registrations (eventId, userId, status, createdAt)
     SELECT ?, ?, 'confirmed', ? WHERE (SELECT COUNT(*) FROM registrations WHERE eventId = ? AND status = 'confirmed') < ?
     ON CONFLICT(eventId, userId) DO UPDATE SET status = 'confirmed', createdAt = excluded.createdAt`,
    eventId,
    viewer.user.id,
    nowIso(),
    eventId,
    event.capacity,
  );
  if (res.changes !== 1) throw new AppError("conflict", "No quedan cupos disponibles.");
  await sendEmail({
    to: viewer.user.email,
    subject: `Inscripción confirmada: ${event.title}`,
    text: `Hola ${viewer.profile.displayName}:\n\nTu inscripción a «${event.title}» quedó confirmada.\n\nFecha: ${formatEventDate(event.startsAt, event.timezone)}\nModalidad: ${event.modality}\n${event.location ? `Lugar: ${event.location}\n` : ""}\nDetalles y calendario: ${site.url}/comunidad/eventos/${event.slug}\n\nSi no puedes asistir, cancela tu inscripción desde la página del evento para liberar el cupo.`,
  }).catch((err) => console.error("[events] No se pudo enviar la confirmación:", err));
}

export async function cancelRegistration(viewer: Viewer | null, eventId: string): Promise<void> {
  if (!viewer) throw new AppError("unauthenticated", "Inicia sesión para gestionar tu inscripción.");
  const db = await getDb();
  const res = await db.run(`UPDATE registrations SET status = 'cancelled' WHERE eventId = ? AND userId = ? AND status = 'confirmed'`, eventId, viewer.user.id);
  if (res.changes !== 1) throw new AppError("not_found", "No tienes una inscripción activa en este evento.");
}

export interface EventInput {
  title: string;
  summary: string;
  description: string;
  format: CommunityEvent["format"];
  modality: CommunityEvent["modality"];
  date: string;
  time: string;
  durationMinutes: number;
  timezone: string;
  location: string | null;
  onlineUrl?: string;
  organizer: string;
  capacity: number;
}

export async function createEvent(viewer: Viewer | null, input: EventInput): Promise<{ slug: string }> {
  if (!viewer || !isModerator(viewer)) throw new AppError("forbidden", "Solo el equipo de moderación puede crear eventos.");
  if (input.modality !== "online" && !input.location) {
    throw new AppError("validation", "Indica la ubicación del evento.", { location: "Obligatorio para eventos presenciales o híbridos." });
  }
  let starts: Date;
  try {
    starts = zonedTimeToUtc(input.date, input.time, input.timezone);
  } catch {
    throw new AppError("validation", "La zona horaria no es válida.", { timezone: "Zona horaria no reconocida (usa formato IANA, p. ej. America/Santiago)." });
  }
  const db = await getDb();
  let slug = slugify(input.title);
  if (await db.first(`SELECT 1 AS x FROM events WHERE slug = ?`, slug)) slug = `${slug}-${input.date}`;
  if (await db.first(`SELECT 1 AS x FROM events WHERE slug = ?`, slug)) slug = `${slug}-${uuid().slice(0, 4)}`;
  await db.run(
    `INSERT INTO events (id, slug, title, summary, description, format, modality, startsAt, endsAt, timezone, location, onlineUrl, organizer, capacity, status, isDemo, createdBy, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', 0, ?, ?)`,
    uuid(),
    slug,
    input.title,
    input.summary,
    input.description,
    input.format,
    input.modality,
    starts.toISOString(),
    new Date(starts.getTime() + input.durationMinutes * 60_000).toISOString(),
    input.timezone,
    input.location,
    input.onlineUrl || null,
    input.organizer,
    input.capacity,
    viewer.user.id,
    nowIso(),
  );
  return { slug };
}

export async function setEventStatus(viewer: Viewer | null, eventId: string, status: CommunityEvent["status"]): Promise<void> {
  if (!viewer || !isModerator(viewer)) throw new AppError("forbidden", "No tienes permisos para esta acción.");
  const db = await getDb();
  const res = await db.run(`UPDATE events SET status = ? WHERE id = ?`, status, eventId);
  if (res.changes !== 1) throw new AppError("not_found", "Evento no encontrado.");
}

export async function eventRegistrants(viewer: Viewer | null, eventId: string): Promise<{ displayName: string; email: string; createdAt: string }[]> {
  if (!viewer || !isModerator(viewer)) throw new AppError("forbidden", "No tienes permisos para esta acción.");
  const db = await getDb();
  return db.all(
    `SELECT p.displayName, u.email, r.createdAt FROM registrations r JOIN users u ON u.id = r.userId JOIN profiles p ON p.userId = r.userId
      WHERE r.eventId = ? AND r.status = 'confirmed' ORDER BY r.createdAt`,
    eventId,
  );
}
