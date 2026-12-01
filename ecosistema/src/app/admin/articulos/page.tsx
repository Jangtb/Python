import Link from "next/link";
import { ActionButton } from "@/components/forms/ActionButton";
import { EmptyState } from "@/components/ui/primitives";
import { pillarName } from "@/lib/content";
import { formatDate } from "@/lib/dates";
import { importCodeArticleAction, unpublishArticleAction } from "@/server/actions/content";
import { requireAdminPage } from "@/server/auth/session";
import { listArticlesForAdmin } from "@/server/services/articles";

const statusBadge = {
  published: <span className="badge badge--resolved">Publicado</span>,
  draft: <span className="badge badge--pending">Borrador</span>,
  code: <span className="badge">Original</span>,
};

export default async function AdminArticlesPage({ searchParams }: { searchParams: Promise<{ eliminado?: string }> }) {
  const viewer = await requireAdminPage("/admin/articulos");
  const { eliminado } = await searchParams;
  const articles = await listArticlesForAdmin(viewer);
  return (
    <>
      <div className="cluster" style={{ justifyContent: "space-between" }}>
        <h1 className="h2">Artículos</h1>
        <Link href="/admin/articulos/nuevo" className="btn btn--accent">
          Escribir artículo
        </Link>
      </div>
      {eliminado && <p className="alert alert--success">Artículo eliminado.</p>}
      <p className="small muted">
        Los artículos <strong>Originales</strong> vienen incluidos en el sitio. Para modificar uno, usa <em>Editar</em>: se copia al editor y desde ahí lo administras como cualquier otro.
      </p>
      {articles.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Título</th>
                <th>Estado</th>
                <th>Pilar</th>
                <th>Actualizado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {articles.map((a) => (
                <tr key={a.slug}>
                  <td>
                    <strong>{a.title}</strong>
                    <div className="xsmall muted">/{a.slug}</div>
                  </td>
                  <td>{statusBadge[a.status]}</td>
                  <td className="xsmall">{pillarName(a.pillar)}</td>
                  <td className="xsmall">{formatDate(a.updatedAt, { day: "numeric", month: "short", year: "numeric" })}</td>
                  <td>
                    <div className="cluster" style={{ ["--cluster-gap" as string]: "0.5rem" }}>
                      {a.status === "code" ? (
                        <ActionButton action={importCodeArticleAction} fields={{ slug: a.slug }} className="text-button" showSuccess={false}>
                          Editar
                        </ActionButton>
                      ) : (
                        <Link href={`/admin/articulos/${a.slug}`} className="text-button">
                          Editar
                        </Link>
                      )}
                      <Link href={`/datos-con-datos/articulos/${a.slug}`} className="text-button" target="_blank">
                        {a.status === "draft" ? "Vista previa" : "Ver"}
                      </Link>
                      {a.status === "published" && (
                        <ActionButton
                          action={unpublishArticleAction}
                          fields={{ slug: a.slug }}
                          className="text-button"
                          showSuccess={false}
                          confirm="¿Despublicar este artículo? Dejará de verse en el sitio."
                        >
                          Despublicar
                        </ActionButton>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="Aún no hay artículos." action={<Link href="/admin/articulos/nuevo">Escribe el primero</Link>} />
      )}
    </>
  );
}
