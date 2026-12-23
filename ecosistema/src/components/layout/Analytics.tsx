import Script from "next/script";
import { analytics } from "@/config/site";

/**
 * Analítica de visitas sin cookies ni datos personales (no requiere banner).
 * - Cloudflare Web Analytics: NEXT_PUBLIC_CF_ANALYTICS_TOKEN (gratis).
 * - Plausible (opcional): NEXT_PUBLIC_PLAUSIBLE_DOMAIN; además registra eventos de conversión.
 * Cada una se carga solo si está configurada.
 */
export function Analytics() {
  return (
    <>
      {analytics.cloudflareToken ? (
        <Script
          defer
          src="https://static.cloudflareinsights.com/beacon.min.js"
          data-cf-beacon={JSON.stringify({ token: analytics.cloudflareToken, spa: true })}
          strategy="afterInteractive"
        />
      ) : null}
      {analytics.plausibleDomain ? (
        <Script defer data-domain={analytics.plausibleDomain} src={analytics.plausibleSrc} strategy="afterInteractive" />
      ) : null}
    </>
  );
}
