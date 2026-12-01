import type { Article } from "@/content/types";
import { Visual } from "@/components/diagrams/Visual";

/** Portada del artículo: fotografía (artículos del panel) o diagrama editorial. */
export function ArticleVisual({ article, decorative = true, eager = false }: { article: Article; decorative?: boolean; eager?: boolean }) {
  if (article.cover) {
    // eslint-disable-next-line @next/next/no-img-element
    return (
      <img
        src={article.cover.src}
        alt={decorative ? "" : article.cover.alt}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        style={{ width: "100%", height: "100%", objectFit: "cover" }}
      />
    );
  }
  return <Visual name={article.visual ?? "data-information"} decorative={decorative} />;
}
