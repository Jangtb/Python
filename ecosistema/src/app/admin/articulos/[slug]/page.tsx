import Link from "next/link";
import { notFound } from "next/navigation";
import { ArticleEditor } from "@/components/admin/ArticleEditor";
import { ActionButton } from "@/components/forms/ActionButton";
import { deleteArticleAction } from "@/server/actions/content";
import { requireAdminPage } from "@/server/auth/session";
import { getArticleForEdit } from "@/server/services/articles";
import { listMedia } from "@/server/services/media";

export default async function EditArticlePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ guardado?: string }>;
}) {
  const { slug } = await params;
  const { guardado } = await searchParams;
  const viewer = await requireAdminPage(`/admin/articulos/${slug}`);
  const [article, media] = await Promise.all([getArticleForEdit(viewer, slug), listMedia(viewer)]);
  if (!article) notFound();
  return (
    <>
      <Link href="/admin/articulos" className="xsmall">
        ← Artículos
      </Link>
      <div className="cluster" style={{ justifyContent: "space-between" }}>
        <h1 className="h2">Editar artículo</h1>
        <span className={`badge ${article.status === "published" ? "badge--resolved" : "badge--pending"}`}>
          {article.status === "published" ? "Publicado" : "Borrador"}
        </span>
      </div>
      {guardado && (
        <p className="alert alert--success" role="status">
          {guardado === "published" ? "Artículo publicado. Ya está visible en el sitio." : "Borrador guardado. Solo administración puede verlo."}
        </p>
      )}
      <ArticleEditor
        key={`${article.slug}-${article.status}`}
        media={media}
        defaults={{
          originalSlug: article.slug,
          slug: article.slug,
          title: article.title,
          excerpt: article.excerpt,
          pillar: article.pillar,
          tags: article.tags.join(", "),
          body: article.body,
          coverMediaId: article.coverMediaId,
          coverAlt: article.coverAlt,
          authorName: article.authorName,
          sources: article.sources.map((s) => [s.title, s.publisher, s.url ?? "", s.year ?? ""].join(" | ").replace(/( \| )+$/, "")).join("\n"),
          featured: article.featured,
          status: article.status,
        }}
      />
      <section className="panel stack stack--sm" aria-label="Eliminar artículo">
        <span className="eyebrow eyebrow--plain">Eliminar</span>
        <p className="xsmall muted">Borra el artículo definitivamente. Si era un artículo original del sitio, vuelve a mostrarse la versión original.</p>
        <ActionButton action={deleteArticleAction} fields={{ slug: article.slug }} className="btn btn--sm btn--danger" confirm="¿Eliminar este artículo definitivamente?">
          Eliminar artículo
        </ActionButton>
      </section>
    </>
  );
}
