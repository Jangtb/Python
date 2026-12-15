import "server-only";
import { profile as defaults } from "@/content/consulting";
import { getDb, json, nowIso } from "@/server/db";
import type { Viewer } from "./accounts";
import { requireAdmin } from "./articles";

/**
 * Perfil profesional: valores por defecto en src/content/consulting.ts,
 * sobrescritos por lo que se edita en /admin/perfil (tabla site_settings).
 * Un campo deja de marcarse como "provisional" cuando se guarda desde el panel.
 * Las secciones nuevas (cifras, años por área, proyectos, metodologías y
 * herramientas agrupadas) no tienen valores por defecto: solo se muestran
 * cuando se completan, para no publicar datos inventados.
 */

export interface TimelineEntry {
  period: string;
  role: string;
  organization: string;
  summary: string;
}

export interface Metric {
  value: string;
  label: string;
}

export interface AreaYears {
  area: string;
  years: number;
}

export interface Project {
  title: string;
  sector: string;
  /** Opcional: solo si hay permiso para nombrar al cliente. */
  client: string;
  period: string;
  role: string;
  challenge: string;
  approach: string;
  results: string;
  methodologies: string[];
  tools: string[];
  featured: boolean;
}

export interface Methodology {
  name: string;
  description: string;
}

export interface ToolGroup {
  category: string;
  items: string[];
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
  metrics: Metric[];
  areaYears: AreaYears[];
  projects: Project[];
  methodologies: Methodology[];
  toolGroups: ToolGroup[];
  provisional: string[];
}

export type StoredProfile = Partial<Omit<ProfessionalProfile, "provisional" | "photoUrl">>;

function filled(v: unknown): boolean {
  return v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0);
}

export async function getStoredProfile(): Promise<StoredProfile> {
  const db = await getDb();
  const row = await db.first<{ value: string }>(`SELECT value FROM site_settings WHERE key = 'profile'`);
  return json<StoredProfile>(row?.value, {});
}

export async function getProfile(): Promise<ProfessionalProfile> {
  const stored = await getStoredProfile();
  const set = (k: keyof StoredProfile) => filled(stored[k]);
  const photoMediaId = stored.photoMediaId ?? null;
  const toolGroups = set("toolGroups") ? stored.toolGroups! : [];
  const provisional = defaults.provisional.filter((field) => {
    if (field === "photo") return !photoMediaId;
    if (field === "stack") return !set("stack") && !set("toolGroups");
    return !set(field as keyof StoredProfile);
  });
  return {
    name: set("name") ? stored.name! : defaults.name,
    headline: set("headline") ? stored.headline! : defaults.headline,
    statement: set("statement") ? stored.statement! : defaults.statement,
    shortBio: set("shortBio") ? stored.shortBio! : defaults.shortBio,
    location: set("location") ? stored.location! : defaults.location,
    photoMediaId,
    photoUrl: photoMediaId ? `/media/${photoMediaId}` : null,
    stack: set("stack") ? stored.stack! : toolGroups.length ? toolGroups.flatMap((g) => g.items) : defaults.stack,
    timeline: set("timeline") ? stored.timeline! : defaults.timeline,
    metrics: stored.metrics ?? [],
    areaYears: stored.areaYears ?? [],
    projects: stored.projects ?? [],
    methodologies: stored.methodologies ?? [],
    toolGroups,
    provisional,
  };
}

export async function saveProfile(viewerInput: Viewer | null, input: StoredProfile): Promise<void> {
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
