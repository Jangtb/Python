/**
 * Tipos mínimos del módulo nativo de Workers usado por la app. Los tipos
 * completos se generan en .cloudflare/types durante `vite dev`/`vite build`.
 */
declare module "cloudflare:workers" {
  export const env: Record<string, unknown>;
}
