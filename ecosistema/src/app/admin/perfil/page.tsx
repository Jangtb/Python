import Link from "next/link";
import { ProfileEditor } from "@/components/admin/ProfileEditor";
import { requireAdminPage } from "@/server/auth/session";
import { listMedia } from "@/server/services/media";
import { getProfile } from "@/server/services/profile";

export default async function ProfilePage() {
  const viewer = await requireAdminPage("/admin/perfil");
  const [profile, media] = await Promise.all([getProfile(), listMedia(viewer)]);
  const keep = (field: string, value: string) => (profile.provisional.includes(field) ? "" : value);
  return (
    <>
      <h1 className="h2">Perfil profesional</h1>
      <p className="small muted">
        Lo que guardes aquí se muestra en <Link href="/consultoria">Consultoría</Link> y <Link href="/consultoria/experiencia">Experiencia</Link>. Los datos de presentación vacíos muestran un texto provisional marcado; las secciones nuevas (cifras, especialidades, proyectos, metodologías y herramientas) no aparecen en el sitio hasta que agregues al menos un elemento.
      </p>
      {profile.provisional.length > 0 && (
        <p className="alert alert--warning">
          <span>
            <strong>Pendiente de completar:</strong>{" "}
            {profile.provisional
              .map((f) => ({ name: "nombre", shortBio: "presentación", location: "ubicación", stack: "herramientas", timeline: "trayectoria", photo: "fotografía" } as Record<string, string>)[f] ?? f)
              .join(", ")}
            .
          </span>
        </p>
      )}
      <ProfileEditor
        media={media}
        defaults={{
          name: keep("name", profile.name),
          headline: profile.headline,
          statement: profile.statement,
          shortBio: keep("shortBio", profile.shortBio),
          location: keep("location", profile.location),
          photoMediaId: profile.photoMediaId,
          metrics: profile.metrics.map((m) => ({ ...m })),
          areaYears: profile.areaYears.map((a) => ({ ...a })),
          projects: profile.projects.map((p) => ({ ...p })),
          methodologies: profile.methodologies.map((m) => ({ ...m })),
          // Si solo existía la lista simple de herramientas, se ofrece como primer grupo.
          toolGroups: profile.toolGroups.length
            ? profile.toolGroups.map((g) => ({ ...g }))
            : profile.provisional.includes("stack")
              ? []
              : [{ category: "Herramientas", items: profile.stack }],
          timeline: profile.provisional.includes("timeline") ? [] : profile.timeline.map((t) => ({ ...t })),
        }}
      />
    </>
  );
}
