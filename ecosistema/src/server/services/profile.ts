import "server-only";
import { profile as defaults } from "@/content/consulting";
import { getDb, json, nowIso } from "@/server/db";
import type { Viewer } from "./accounts";
import { requireAdmin } from "./articles";

/**
 * Perfil profesional: valores por defecto en src/content/consulting.ts,
 * sobrescritos por lo que se edita en /admin/perfil (tabla site_settings).
 * Un campo deja de marcarse como "provisional" cuando se guarda desde el panel.
 */

export interface TimelineEntry {
  period: string;
  role: string;
  organization: string;
  summary: string;
}

export interface ProfessionalProfile {
  name: string;
  headline: string;
  statement: string;
  shortBio: string;
  location: string;
  photoMediaId: string | null;
  photoUrl: string | null;
  stack: string[];
  timeline: TimelineEntry[];
  provisional: string[];
}

type Stored = Partial<Omit<ProfessionalProfile, "provisional" | "photoUrl">>;

export async function getProfile(): Promise<ProfessionalProfile> {
  const db = await getDb();
  const row = await db.first<{ value: string }>(`SELECT value FROM site_settings WHERE key = 'profile'`);
  const stored = json<Stored>(row?.value, {});
  const set = (k: keyof Stored) => stored[k] !== undefined && stored[k] !== null && stored[k] !== "" && !(Array.isArray(stored[k]) && (stored[k] as unknown[]).length === 0);
  const photoMediaId = stored.photoMediaId ?? null;
  const provisional = defaults.provisional.filter((field) => {
    if (field === "photo") return !photoMediaId;
    return !set(field as keyof Stored);
  });
  return {
    name: set("name") ? stored.name! : defaults.name,
    headline: set("headline") ? stored.headline! : defaults.headline,
    statement: set("statement") ? stored.statement! : defaults.statement,
    shortBio: set("shortBio") ? stored.shortBio! : defaults.shortBio,
    location: set("location") ? stored.location! : defaults.location,
    photoMediaId,
    photoUrl: photoMediaId ? `/media/${photoMediaId}` : null,
    stack: set("stack") ? stored.stack! : defaults.stack,
    timeline: set("timeline") ? stored.timeline! : defaults.timeline,
    provisional,
  };
}

export async function saveProfile(viewerInput: Viewer | null, input: Stored): Promise<void> {
  const viewer = requireAdmin(viewerInput);
  const db = await getDb();
  await db.run(
    `INSERT INTO site_settings (key, value, updatedAt, updatedBy) VALUES ('profile', ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt, updatedBy = excluded.updatedBy`,
    JSON.stringify(input),
    nowIso(),
    viewer.user.id,
  );
}
