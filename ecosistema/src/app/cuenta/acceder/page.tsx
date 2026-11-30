import Link from "next/link";
import { AuthShell } from "@/components/layout/AuthShell";
import { TokenConfirmForm } from "@/components/forms/AuthForms";
import { consumeLoginAction } from "@/server/actions/auth";
import { safeNext } from "@/server/auth/session";

export const metadata = { title: "Entrar" };

/** Destino del enlace enviado por correo. Se entra con un botón (POST) para que los escáneres de correo no consuman el enlace. */
export default async function AccessPage({ searchParams }: { searchParams: Promise<{ token?: string; next?: string }> }) {
  const { token, next } = await searchParams;
  return (
    <AuthShell
      title="Entrar a Datos con Datos"
      lead="Confirma que eres tú para iniciar sesión en este dispositivo."
      footer={
        <>
          ¿El enlace expiró? <Link href="/cuenta/ingresar">Solicita uno nuevo</Link>.
        </>
      }
    >
      {token ? (
        <TokenConfirmForm token={token} action={consumeLoginAction} label="Entrar" extra={{ next: safeNext(next) }} />
      ) : (
        <p className="alert alert--danger">El enlace está incompleto. Ábrelo nuevamente desde el correo.</p>
      )}
    </AuthShell>
  );
}
