import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/layout/AuthShell";
import { LoginForm } from "@/components/forms/AuthForms";
import { getViewer, safeNext } from "@/server/auth/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ingresar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const target = safeNext(next);
  if (await getViewer()) redirect(target);
  return (
    <AuthShell
      title="Ingresar"
      lead="Sin contraseñas: te enviamos un enlace de acceso a tu correo."
      footer={
        <>
          ¿Aún no tienes cuenta? <Link href={`/cuenta/registro?next=${encodeURIComponent(target)}`}>Crear una cuenta</Link>
        </>
      }
    >
      <LoginForm next={target} />
    </AuthShell>
  );
}
