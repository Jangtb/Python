import Link from "next/link";
import { ArticleEditor } from "@/components/admin/ArticleEditor";
import { requireAdminPage } from "@/server/auth/session";
import { listMedia } from "@/server/services/media";
import { getProfile } from "@/server/services/profile";

export default async function NewArticlePage() {
  const viewer = await requireAdminPage("/admin/articulos/nuevo");
  const [media, profile] = await Promise.all([listMedia(viewer), getProfile()]);
  return (
    <>
      <Link href="/admin/articulos" className="xsmall">
        ← Artículos
      </Link>
      <h1 className="h2">Nuevo artículo</h1>
      <ArticleEditor
        media={media}
        defaults={{
          originalSlug: null,
          slug: "",
          title: "",
          excerpt: "",
          pillar: "",
          tags: "",
          body: "",
          coverMediaId: null,
          coverAlt: "",
          authorName: profile.provisional.includes("name") ? "Redacción DCD" : profile.name,
          sources: "",
          featured: false,
          status: "new",
        }}
      />
    </>
  );
}
