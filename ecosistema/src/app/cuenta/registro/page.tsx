import Link from "next/link";
import { serverEnv } from "@/config/env";
import { AuthShell } from "@/components/layout/AuthShell";
import { RegisterForm } from "@/components/forms/AuthForms";
import { safeNext } from "@/server/auth/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Crear cuenta" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string; admin?: string }> }) {
  const { next, admin } = await searchParams;
  const target = safeNext(next);

  // Modo previo al lanzamiento: el registro abierto espera al dominio propio.
  // ?admin=1 permite que la persona administradora (ADMIN_EMAILS) cree su cuenta.
  if (serverEnv.email.prelaunch && admin !== "1") {
    return (
      <AuthShell
        title="La comunidad abre pronto"
        lead="Estamos preparando la Comunidad de Datos. El registro se habilitará muy pronto."
        footer={
          <>
            ¿Administras el sitio? <Link href="/cuenta/ingresar">Ingresar</Link> · <Link href="/cuenta/registro?admin=1">Crear cuenta de administración</Link>
          </>
        }
      >
        <div className="stack">
          <p className="small muted">Mientras tanto puedes leer las conversaciones, revisar los eventos y escribirnos si tienes una consulta.</p>
          <div className="cluster">
            <Link href="/comunidad" className="btn btn--accent">
              Explorar la comunidad
            </Link>
            <Link href="/contacto" className="btn btn--secondary">
              Escribirnos
            </Link>
          </div>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={admin === "1" && serverEnv.email.prelaunch ? "Cuenta de administración" : "Únete a la Comunidad de Datos"}
      lead="Es gratis y sin contraseñas: entras con un enlace que llega a tu correo."
      footer={
        <>
          ¿Ya tienes cuenta? <Link href={`/cuenta/ingresar?next=${encodeURIComponent(target)}`}>Ingresar</Link>
        </>
      }
    >
      <RegisterForm next={target} />
    </AuthShell>
  );
}
