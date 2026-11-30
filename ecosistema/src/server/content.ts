import "server-only";
import type { Article } from "@/content/types";
import { localSource, type ContentSource } from "@/lib/content";
import type { Viewer } from "@/server/services/accounts";
import { getDbArticle, listPublishedDbArticles } from "@/server/services/articles";

/**
 * Fuente de contenido de las páginas: artículos del código + artículos
 * publicados desde /admin (estos tienen prioridad si comparten slug).
 */
export const contentSource: ContentSource = {
  ...localSource,
  async listArticles(): Promise<Article[]> {
    const [dbArticles, codeArticles] = await Promise.all([listPublishedDbArticles(), localSource.listArticles()]);
    const dbSlugs = new Set(dbArticles.map((a) => a.slug));
    return [...dbArticles, ...codeArticles.filter((a) => !dbSlugs.has(a.slug)).map((a) => ({ ...a, origin: "code" as const }))].sort((a, b) =>
      b.publishedAt.localeCompare(a.publishedAt),
    );
  },
  async getArticle(slug: string, viewer?: unknown): Promise<Article | null> {
    const fromDb = await getDbArticle(slug, (viewer as Viewer | null) ?? null);
    if (fromDb) return fromDb.article;
    // Si el artículo del código fue importado al panel y se despublicó, no se muestra.
    const local = await localSource.getArticle(slug);
    if (!local) return null;
    const overridden = await getDbArticle(slug, { user: { role: "admin" } } as Viewer);
    return overridden ? null : { ...local, origin: "code" };
  },
};
