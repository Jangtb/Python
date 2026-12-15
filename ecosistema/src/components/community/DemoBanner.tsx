import Link from "next/link";
import { integrations, serverEnv } from "@/config/env";

/** Aviso honesto del modo demostración: datos locales y contenido de ejemplo. */
export function DemoBanner() {
  const seeded = process.env.SEED_DEMO !== "false";
  const prelaunch = serverEnv.email.prelaunch;
  if (!seeded && integrations.email && !prelaunch) return null;
  return (
    <div className="demo-banner" role="note">
      <div className="container">
        <strong>{prelaunch ? "Próximamente." : "Modo demostración."}</strong>
        {prelaunch && <span>El registro en la comunidad abrirá muy pronto.</span>}
        {seeded && <span>Las publicaciones, perfiles y eventos marcados como «Ejemplo» son ficticios.</span>}
        {!integrations.email && !prelaunch && <span>Sin proveedor de correo: los enlaces de verificación se muestran en pantalla.</span>}
        <Link href="/comunidad/normas">Normas de la comunidad</Link>
      </div>
    </div>
  );
}
