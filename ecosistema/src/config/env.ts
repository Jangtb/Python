import "server-only";
import { env as workerEnv } from "cloudflare:workers";

/**
 * Variables de entorno del servidor. Nunca importar desde componentes cliente.
 * En Cloudflare se definen en el panel del Worker (Settings → Variables and
 * Secrets) y se leen del `env` del Worker; en local, de `.dev.vars`. Como
 * respaldo (pruebas en Node) se usa process.env. Se leen en cada acceso.
 */
export function readEnv(name: string): string | undefined {
  const fromWorker = (workerEnv as Record<string, unknown>)[name];
  const value = typeof fromWorker === "string" ? fromWorker : process.env[name];
  return value && value.trim() !== "" ? value.trim() : undefined;
}
const read = readEnv;

export const serverEnv = {
  get isProduction(): boolean {
    return process.env.NODE_ENV === "production";
  },
  get adminEmails(): string[] {
    return (read("ADMIN_EMAILS") ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
  },
  /** Muestra en pantalla los enlaces que irían por correo cuando no hay proveedor (desarrollo o pruebas). */
  get exposeDevLinks(): boolean {
    return read("EXPOSE_DEV_LINKS") === "true" || process.env.NODE_ENV !== "production";
  },
  email: {
    get resendApiKey() {
      return read("RESEND_API_KEY");
    },
    get from() {
      return read("EMAIL_FROM");
    },
    get contactInbox() {
      return read("CONTACT_INBOX");
    },
    /**
     * Modo previo al lanzamiento: con el remitente de prueba de Resend
     * (@resend.dev) solo se puede escribir al dueño de la cuenta de Resend,
     * así que el registro abierto y el boletín quedan en pausa. Se abren solos
     * al usar un remitente del dominio propio.
     */
    get prelaunch() {
      return /@resend\.dev>?\s*$/i.test(read("EMAIL_FROM") ?? "");
    },
  },
  brevo: {
    get apiKey() {
      return read("BREVO_API_KEY");
    },
    get listId() {
      return read("BREVO_LIST_ID");
    },
  },
  turnstile: {
    get secretKey() {
      return read("TURNSTILE_SECRET_KEY");
    },
  },
};

export const integrations = {
  get email() {
    return Boolean(serverEnv.email.resendApiKey && serverEnv.email.from);
  },
  get brevo() {
    return Boolean(serverEnv.brevo.apiKey && serverEnv.brevo.listId);
  },
  get turnstile() {
    return Boolean(serverEnv.turnstile.secretKey && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  },
};
