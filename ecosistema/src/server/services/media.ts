import "server-only";
import { uuid } from "@/server/auth/crypto";
import { getDb, nowIso } from "@/server/db";
import { AppError } from "@/server/errors";
import type { Viewer } from "./accounts";
import { requireAdmin } from "./articles";

/**
 * Biblioteca de imágenes. El navegador las optimiza (redimensiona y comprime)
 * antes de subirlas; aquí se validan tipo y tamaño y se guardan en D1.
 */
export const MAX_IMAGE_BYTES = 1_000_000;
const ALLOWED = ["image/webp", "image/jpeg", "image/png"];

export interface MediaItem {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  width: number | null;
  height: number | null;
  alt: string;
  createdAt: string;
  url: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(bin);
}

/** Verifica la firma real del archivo (no basta con la extensión o el tipo declarado). */
function sniff(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP") return "image/webp";
  return null;
}

export async function saveMedia(
  viewerInput: Viewer | null,
  input: { filename: string; bytes: Uint8Array; width: number | null; height: number | null; alt: string },
): Promise<MediaItem> {
  const viewer = requireAdmin(viewerInput);
  if (input.bytes.length === 0) throw new AppError("validation", "El archivo está vacío.");
  if (input.bytes.length > MAX_IMAGE_BYTES) throw new AppError("validation", "La imagen supera 1 MB incluso después de optimizarla. Usa una imagen más pequeña.");
  const contentType = sniff(input.bytes);
  if (!contentType || !ALLOWED.includes(contentType)) throw new AppError("validation", "Formato no admitido. Usa JPG, PNG o WebP.");
  const db = await getDb();
  const id = uuid();
  const createdAt = nowIso();
  const filename = input.filename.replace(/[^\p{L}\p{N}._ -]/gu, "").slice(0, 120) || "imagen";
  const alt = input.alt.trim().slice(0, 300);
  await db.run(
    `INSERT INTO media (id, filename, contentType, size, width, height, alt, data, createdAt, uploadedBy) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    filename,
    contentType,
    input.bytes.length,
    input.width,
    input.height,
    alt,
    bytesToBase64(input.bytes),
    createdAt,
    viewer.user.id,
  );
  return { id, filename, contentType, size: input.bytes.length, width: input.width, height: input.height, alt, createdAt, url: `/media/${id}` };
}

export async function listMedia(viewer: Viewer | null): Promise<MediaItem[]> {
  requireAdmin(viewer);
  const db = await getDb();
  const rows = await db.all<Omit<MediaItem, "url">>(`SELECT id, filename, contentType, size, width, height, alt, createdAt FROM media ORDER BY createdAt DESC`);
  return rows.map((r) => ({ ...r, url: `/media/${r.id}` }));
}

/** Datos binarios para servir la imagen públicamente. */
export async function getMediaFile(id: string): Promise<{ contentType: string; bytes: Uint8Array<ArrayBuffer> } | null> {
  if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) return null;
  const db = await getDb();
  const row = await db.first<{ contentType: string; data: string }>(`SELECT contentType, data FROM media WHERE id = ?`, id);
  if (!row) return null;
  const bin = atob(row.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { contentType: row.contentType, bytes };
}

export async function updateMediaAlt(viewer: Viewer | null, id: string, alt: string): Promise<void> {
  requireAdmin(viewer);
  const db = await getDb();
  const res = await db.run(`UPDATE media SET alt = ? WHERE id = ?`, alt.trim().slice(0, 300), id);
  if (res.changes !== 1) throw new AppError("not_found", "Imagen no encontrada.");
}

/** Dónde se usa una imagen (para avisar antes de borrarla). */
export async function mediaUsage(id: string): Promise<string[]> {
  const db = await getDb();
  const url = `/media/${id}`;
  const rows = await db.all<{ title: string }>(`SELECT title FROM articles WHERE coverMediaId = ? OR instr(body, ?) > 0`, id, url);
  const out = rows.map((r) => `Artículo: ${r.title}`);
  const profile = await db.first<{ value: string }>(`SELECT value FROM site_settings WHERE key = 'profile'`);
  if (profile && profile.value.includes(id)) out.push("Perfil profesional (fotografía)");
  return out;
}

export async function deleteMedia(viewer: Viewer | null, id: string): Promise<void> {
  requireAdmin(viewer);
  const usage = await mediaUsage(id);
  if (usage.length) throw new AppError("conflict", `La imagen está en uso (${usage.join("; ")}). Quítala de ahí antes de borrarla.`);
  const db = await getDb();
  const res = await db.run(`DELETE FROM media WHERE id = ?`, id);
  if (res.changes !== 1) throw new AppError("not_found", "Imagen no encontrada.");
}
