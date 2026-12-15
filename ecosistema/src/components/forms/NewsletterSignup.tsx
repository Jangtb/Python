import { serverEnv } from "@/config/env";
import { NewsletterForm } from "./NewsletterForm";

/** Formulario del boletín, o aviso de "próximamente" mientras el sitio no puede enviar correos a terceros. */
export function NewsletterSignup({ source, idPrefix }: { source: string; idPrefix?: string }) {
  if (serverEnv.email.prelaunch) {
    return (
      <div className="alert alert--info" role="note">
        <span>
          <strong>El boletín abre próximamente.</strong> Mientras tanto, puedes seguir los nuevos artículos en esta sección.
        </span>
      </div>
    );
  }
  return <NewsletterForm source={source} idPrefix={idPrefix} />;
}
