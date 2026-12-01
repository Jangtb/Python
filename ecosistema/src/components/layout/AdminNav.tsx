"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function AdminNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  const links = [
    { href: "/admin", label: "Resumen" },
    { href: "/admin/moderacion", label: "Moderación" },
    { href: "/admin/eventos", label: "Eventos" },
    ...(isAdmin
      ? [
          { href: "/admin/articulos", label: "Artículos" },
          { href: "/admin/medios", label: "Imágenes" },
          { href: "/admin/perfil", label: "Perfil profesional" },
          { href: "/admin/solicitudes", label: "Solicitudes" },
          { href: "/admin/miembros", label: "Miembros" },
        ]
      : []),
  ];
  return (
    <nav className="admin-nav" aria-label="Administración">
      {links.map((l) => (
        <Link key={l.href} href={l.href} aria-current={pathname === l.href || (l.href !== "/admin" && pathname.startsWith(`${l.href}/`)) ? "page" : undefined}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
