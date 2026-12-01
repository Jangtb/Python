"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/lib/action-state";
import { getViewer } from "@/server/auth/session";
import { AppError } from "@/server/errors";
import { deleteArticle, importCodeArticle, saveArticle, unpublishArticle } from "@/server/services/articles";
import { deleteMedia, updateMediaAlt } from "@/server/services/media";
import { saveProfile } from "@/server/services/profile";
import { articleSchema, profileContentSchema } from "@/validation/schemas";
import { runAction } from "./run";

function revalidateEditorial(slug?: string) {
  revalidatePath("/", "layout");
  revalidatePath("/datos-con-datos", "layout");
  if (slug) revalidatePath(`/datos-con-datos/articulos/${slug}`);
}

export async function saveArticleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let target = "";
  const state = await runAction(formData, articleSchema, async (data) => {
    const { slug, status } = await saveArticle(
      await getViewer(),
      {
        originalSlug: data.originalSlug,
        slug: data.slug,
        title: data.title,
        excerpt: data.excerpt,
        pillar: data.pillar,
        tags: data.tags,
        body: data.body,
        coverMediaId: data.coverMediaId,
        coverAlt: data.coverAlt,
        authorName: data.authorName,
        sources: data.sources,
        featured: data.featured,
      },
      data.intent === "publish",
    );
    revalidateEditorial(slug);
    revalidatePath("/admin/articulos");
    // Siempre se redirige: la página muestra la confirmación y el editor se recarga con el estado nuevo.
    target = `/admin/articulos/${slug}?guardado=${status}`;
  });
  if (state.status === "success" && target) redirect(target);
  return state;
}

export async function unpublishArticleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, null, async (_d, raw) => {
    if (!raw.slug) throw new AppError("validation", "Artículo inválido.");
    await unpublishArticle(await getViewer(), raw.slug);
    revalidateEditorial(raw.slug);
    revalidatePath("/admin/articulos");
    return { message: "El artículo volvió a borrador y ya no es visible públicamente." };
  });
}

export async function deleteArticleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await runAction(formData, null, async (_d, raw) => {
    if (!raw.slug) throw new AppError("validation", "Artículo inválido.");
    await deleteArticle(await getViewer(), raw.slug);
    revalidateEditorial(raw.slug);
  });
  if (state.status === "success") redirect("/admin/articulos?eliminado=1");
  return state;
}

export async function importCodeArticleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let slug = "";
  const state = await runAction(formData, null, async (_d, raw) => {
    if (!raw.slug) throw new AppError("validation", "Artículo inválido.");
    await importCodeArticle(await getViewer(), raw.slug);
    slug = raw.slug;
  });
  if (state.status === "success") redirect(`/admin/articulos/${slug}`);
  return state;
}

export async function saveProfileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, profileContentSchema, async (data) => {
    await saveProfile(await getViewer(), data);
    revalidatePath("/consultoria", "layout");
    revalidatePath("/admin/perfil");
    return { message: "Perfil actualizado. Los cambios ya se ven en Consultoría." };
  });
}

export async function updateMediaAltAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, null, async (_d, raw) => {
    if (!raw.id) throw new AppError("validation", "Imagen inválida.");
    await updateMediaAlt(await getViewer(), raw.id, raw.alt ?? "");
    revalidatePath("/admin/medios");
    return { message: "Descripción guardada." };
  });
}

export async function deleteMediaAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, null, async (_d, raw) => {
    if (!raw.id) throw new AppError("validation", "Imagen inválida.");
    await deleteMedia(await getViewer(), raw.id);
    revalidatePath("/admin/medios");
    return { message: "Imagen eliminada." };
  });
}
