import Link from "next/link";
import { AuthShell } from "@/components/layout/AuthShell";
import { RegisterForm } from "@/components/forms/AuthForms";
import { safeNext } from "@/server/auth/session";

export const metadata = { title: "Crear cuenta" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const target = safeNext(next);
  return (
    <AuthShell
      title="Únete a la Comunidad de Datos"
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
