import { bindings, defineConfig, defineWorker } from "cf/config";

/**
 * Worker de Cloudflare del ecosistema.
 *
 * - DB: base D1 (creada en el primer despliegue; ver D1_DATABASE_ID). El esquema y
 *   los datos de ejemplo los aplica la propia aplicación (src/server/db).
 * - Configuración en tiempo de ejecución (ADMIN_EMAILS, RESEND_API_KEY, …):
 *   en producción se carga en el panel de Cloudflare (Workers → datoscondatos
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

/** ID de la base D1 `datoscondatos` (Cloudflare → Storage & Databases → D1). No es un secreto. */
const D1_DATABASE_ID = "92965c73-1773-4e70-b0b0-16b38a8825b0";

export default defineConfig({
  worker: defineWorker(({ mode }) => ({
    name: "datoscondatos",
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
      // En producción se referencia la base ya creada por su ID (así la
      // configuración coincide con la del panel y `cf deploy` no se detiene
      // por conflicto). En local basta el nombre.
      DB: bindings.d1(mode === "production" ? { id: D1_DATABASE_ID } : { name: "datoscondatos" }),
      // Solo en local (dev y `npm run build:local`): valores leídos de .dev.vars.
      ...(mode !== "production" ? Object.fromEntries(runtimeConfig.map((name) => [name, bindings.secret()])) : {}),
    },
  })),
});
