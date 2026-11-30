import "server-only";
import { integrations, serverEnv } from "@/config/env";
import { AppError } from "./errors";
import { getDb } from "./db";

/**
 * Controles antispam en capas:
 *  1. Honeypot (campo oculto que un humano no completa).
 *  2. Tiempo mínimo de llenado (los bots envían en milisegundos).
 *  3. Cloudflare Turnstile, si está configurado.
 *  4. Límites de frecuencia persistentes en la base (por IP en formularios
 *     públicos, por usuario en acciones de miembros).
 *  5. Heurísticas de contenido (exceso de enlaces, texto repetido).
 */

export const HONEYPOT_FIELD = "website_url";
export const STARTED_FIELD = "form_started";
const MIN_FILL_MS = 2500;

export function assertHuman(form: Record<string, string>): void {
  if ((form[HONEYPOT_FIELD] ?? "").trim() !== "") {
    throw new AppError("spam", "No pudimos procesar el envío. Inténtalo nuevamente.");
  }
  const started = Number(form[STARTED_FIELD]);
  if (Number.isFinite(started) && started > 0 && Date.now() - started < MIN_FILL_MS) {
    throw new AppError("spam", "El formulario se envió demasiado rápido. Revisa los datos y vuelve a enviarlo.");
  }
}

export async function verifyTurnstile(form: Record<string, string>, ip: string | null): Promise<void> {
  if (!integrations.turnstile) return;
  const token = form["cf-turnstile-response"];
  if (!token) throw new AppError("spam", "Completa la verificación antispam.");
  const body = new URLSearchParams({ secret: serverEnv.turnstile.secretKey ?? "", response: token });
  if (ip) body.set("remoteip", ip);
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body,
    signal: AbortSignal.timeout(8000),
  });
  const data = (await res.json().catch(() => ({ success: false }))) as { success?: boolean };
  if (!data.success) throw new AppError("spam", "La verificación antispam falló. Inténtalo nuevamente.");
}

/* — Límite de frecuencia persistente (compartido entre instancias del Worker) — */
export async function rateLimit(key: string, max: number, windowMs: number): Promise<void> {
  const db = await getDb();
  const now = Date.now();
  const row = await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM rate_limits WHERE key = ? AND at > ?`, key, now - windowMs);
  if ((row?.n ?? 0) >= max) {
    throw new AppError("rate_limited", "Has realizado demasiados intentos. Espera unos minutos y vuelve a intentarlo.");
  }
  await db.batch([
    { sql: `INSERT INTO rate_limits (key, at) VALUES (?, ?)`, params: [key, now] },
    // Limpieza oportunista de registros de más de un día.
    { sql: `DELETE FROM rate_limits WHERE at < ?`, params: [now - 86_400_000] },
  ]);
}

export function countLinks(text: string): number {
  return (text.match(/https?:\/\/|www\./gi) ?? []).length;
}

export interface ContentAssessment {
  verdict: "ok" | "review" | "reject";
  reason?: string;
}

/** Evalúa texto publicado por miembros según su nivel de confianza. */
export function assessContent(text: string, trustLevel: 0 | 1): ContentAssessment {
  const links = countLinks(text);
  if (/(.)\1{14,}/.test(text)) return { verdict: "reject", reason: "El texto contiene caracteres repetidos en exceso." };
  if (links > 6) return { verdict: "reject", reason: "El texto contiene demasiados enlaces." };
  if (trustLevel === 0 && links > 2) return { verdict: "reject", reason: "Las cuentas nuevas pueden incluir hasta 2 enlaces por publicación." };
  if (trustLevel === 0 && links > 0) return { verdict: "review" };
  return { verdict: "ok" };
}
