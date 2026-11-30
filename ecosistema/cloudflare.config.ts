import { bindings, defineConfig, defineWorker } from "cf/config";

/**
 * Worker de Cloudflare del ecosistema.
 *
 * - DB: base D1. Se crea automáticamente en el primer despliegue; el esquema y
 *   los datos de ejemplo los aplica la propia aplicación (src/server/db).
 * - Configuración en tiempo de ejecución (ADMIN_EMAILS, RESEND_API_KEY, …):
 *   en producción se carga en el panel de Cloudflare (Workers → ecosistema-datos
 *   → Settings → Variables and Secrets) y llega al Worker sin declararla aquí.
 *   En los modos locales se declara para leerla desde .dev.vars.
 *   Todo es opcional: sin estos valores la app funciona en modo demostración.
 * - Las variables NEXT_PUBLIC_* se incrustan al compilar (ver .env.example).
 */
const runtimeConfig = [
  "ADMIN_EMAILS",
  "SEED_DEMO",
  "EXPOSE_DEV_LINKS",
  "RESEND_API_KEY",
  "EMAIL_FROM",
  "CONTACT_INBOX",
  "BREVO_API_KEY",
  "BREVO_LIST_ID",
  "TURNSTILE_SECRET_KEY",
] as const;

export default defineConfig({
  worker: defineWorker(({ mode }) => ({
    name: "ecosistema-datos",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-11-30",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ name: "ecosistema-datos" }),
      // Solo en local (dev y `npm run build:local`): valores leídos de .dev.vars.
      ...(mode !== "production" ? Object.fromEntries(runtimeConfig.map((name) => [name, bindings.secret()])) : {}),
    },
  })),
});
