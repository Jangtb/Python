import "server-only";
import { integrations, serverEnv } from "@/config/env";
import { uuid } from "@/server/auth/crypto";
import { getDb, nowIso } from "@/server/db";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}

export interface EmailResult {
  delivered: "resend" | "local";
}

/**
 * Adaptador de correo.
 * - Con RESEND_API_KEY + EMAIL_FROM: envía vía API de Resend.
 * - Sin credenciales: registra el mensaje en la bandeja local (outbox) para
 *   poder revisarlo en /admin y en desarrollo. Nunca simula un envío real.
 */
export async function sendEmail(message: EmailMessage): Promise<EmailResult> {
  let delivered: EmailResult["delivered"] = "local";

  if (integrations.email) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serverEnv.email.resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: serverEnv.email.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error(`[email] Resend respondió ${response.status}: ${detail.slice(0, 300)}`);
      throw new Error("No fue posible enviar el correo.");
    }
    delivered = "resend";
  } else if (serverEnv.isProduction) {
    console.warn("[email] Proveedor de correo no configurado: el mensaje quedó solo en la bandeja local.");
  }

  const db = await getDb();
  await db.batch([
    { sql: `INSERT INTO outbox (id, recipient, subject, body, delivered, createdAt) VALUES (?, ?, ?, ?, ?, ?)`, params: [uuid(), message.to, message.subject, message.text, delivered, nowIso()] },
    // La bitácora conserva solo los últimos 200 mensajes.
    { sql: `DELETE FROM outbox WHERE id NOT IN (SELECT id FROM outbox ORDER BY createdAt DESC LIMIT 200)` },
  ]);

  return { delivered };
}

/** Devuelve el enlace para mostrar en pantalla solo si no hay proveedor y estamos en modo demostración. */
export function devLinkIfLocal(result: EmailResult, link: string): string | undefined {
  return result.delivered === "local" && serverEnv.exposeDevLinks ? link : undefined;
}
