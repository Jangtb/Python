import { MediaLibrary } from "@/components/admin/MediaLibrary";
import { requireAdminPage } from "@/server/auth/session";
import { listMedia } from "@/server/services/media";

export default async function MediaPage() {
  const viewer = await requireAdminPage("/admin/medios");
  const media = await listMedia(viewer);
  return (
    <>
      <h1 className="h2">Imágenes</h1>
      <p className="small muted">
        Sube fotos para tus artículos y tu perfil. Usa <em>Copiar para artículo</em> y pega el texto en el contenido de un artículo donde quieras que aparezca la imagen.
      </p>
      <MediaLibrary initial={media} />
    </>
  );
}
