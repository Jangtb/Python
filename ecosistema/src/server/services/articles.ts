import "server-only";
import { articles as codeArticles, pillars } from "@/content/dcd";
import type { Article, Source } from "@/content/types";
import { markdownToPlain, parseArticleMarkdown } from "@/lib/markdown";
import { slugify } from "@/lib/text";
import { bool, getDb, json, nowIso } from "@/server/db";
import { AppError } from "@/server/errors";
import type { Viewer } from "./accounts";

/**
 * Artículos escritos desde /admin. Conviven con los artículos del código
 * (src/content/dcd.ts): si un slug existe en ambos, manda el del panel.
 */

export function requireAdmin(viewer: Viewer | null): Viewer {
  if (viewer?.user.role !== "admin") throw new AppError("forbidden", "Solo administración puede gestionar el contenido.");
  return viewer;
}

export interface ArticleRow {
  slug: string;
  title: string;
  excerpt: string;
  pillar: string;
  tags: string;
  body: string;
  coverMediaId: string | null;
  coverAlt: string | null;
  authorName: string;
  sources: string;
  featured: number;
  status: "draft" | "published";
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function rowToArticle(r: ArticleRow): Article {
  return {
    slug: r.slug,
    title: r.title,
    excerpt: r.excerpt,
    pillar: r.pillar,
    tags: json<string[]>(r.tags, []),
    publishedAt: (r.publishedAt ?? r.updatedAt).slice(0, 10),
    updatedAt: r.updatedAt.slice(0, 10),
    author: { name: r.authorName, role: "Datos con Datos" },
    cover: r.coverMediaId ? { src: `/media/${r.coverMediaId}`, alt: r.coverAlt ?? "" } : undefined,
    // Sin foto: se usa el diagrama del artículo original (si se importó desde el código) o uno genérico.
    visual: r.coverMediaId ? undefined : (codeArticles.find((a) => a.slug === r.slug)?.visual ?? "data-information"),
    featured: bool(r.featured),
    origin: "admin",
    blocks: parseArticleMarkdown(r.body),
    sources: json<Source[]>(r.sources, []),
  };
}

export async function listPublishedDbArticles(): Promise<Article[]> {
  const db = await getDb();
  const rows = await db.all<ArticleRow>(`SELECT * FROM articles WHERE status = 'published' ORDER BY publishedAt DESC`);
  return rows.map(rowToArticle);
}

/** Artículo del panel; los borradores solo se entregan a administración (vista previa). */
export async function getDbArticle(slug: string, viewer: Viewer | null): Promise<{ article: Article; status: ArticleRow["status"] } | null> {
  const db = await getDb();
  const row = await db.first<ArticleRow>(`SELECT * FROM articles WHERE slug = ?`, slug);
  if (!row) return null;
  if (row.status !== "published" && viewer?.user.role !== "admin") return null;
  return { article: rowToArticle(row), status: row.status };
}

export interface AdminArticleSummary {
  slug: string;
  title: string;
  pillar: string;
  status: "draft" | "published" | "code";
  updatedAt: string;
  publishedAt: string | null;
  overridesCode: boolean;
}

export async function listArticlesForAdmin(viewer: Viewer | null): Promise<AdminArticleSummary[]> {
  requireAdmin(viewer);
  const db = await getDb();
  const rows = await db.all<ArticleRow>(`SELECT * FROM articles ORDER BY updatedAt DESC`);
  const dbSlugs = new Set(rows.map((r) => r.slug));
  return [
    ...rows.map((r) => ({
      slug: r.slug,
      title: r.title,
      pillar: r.pillar,
      status: r.status,
      updatedAt: r.updatedAt,
      publishedAt: r.publishedAt,
      overridesCode: codeArticles.some((a) => a.slug === r.slug),
    })),
    ...codeArticles
      .filter((a) => !dbSlugs.has(a.slug))
      .map((a) => ({ slug: a.slug, title: a.title, pillar: a.pillar, status: "code" as const, updatedAt: a.publishedAt, publishedAt: a.publishedAt, overridesCode: false })),
  ];
}

export interface ArticleEditable {
  slug: string;
  title: string;
  excerpt: string;
  pillar: string;
  tags: string[];
  body: string;
  coverMediaId: string | null;
  coverAlt: string;
  authorName: string;
  sources: Source[];
  featured: boolean;
  status: "draft" | "published" | "new";
}

export async function getArticleForEdit(viewer: Viewer | null, slug: string): Promise<ArticleEditable | null> {
  requireAdmin(viewer);
  const db = await getDb();
  const row = await db.first<ArticleRow>(`SELECT * FROM articles WHERE slug = ?`, slug);
  if (row) {
    return {
      slug: row.slug,
      title: row.title,
      excerpt: row.excerpt,
      pillar: row.pillar,
      tags: json<string[]>(row.tags, []),
      body: row.body,
      coverMediaId: row.coverMediaId,
      coverAlt: row.coverAlt ?? "",
      authorName: row.authorName,
      sources: json<Source[]>(row.sources, []),
      featured: bool(row.featured),
      status: row.status,
    };
  }
  return null;
}

export interface ArticleInput {
  originalSlug: string | null;
  slug: string;
  title: string;
  excerpt: string;
  pillar: string;
  tags: string[];
  body: string;
  coverMediaId: string | null;
  coverAlt: string;
  authorName: string;
  sources: Source[];
  featured: boolean;
}

/** Guarda (crea o actualiza). `publish`: true publica, false deja como borrador. */
export async function saveArticle(viewerInput: Viewer | null, input: ArticleInput, publish: boolean): Promise<{ slug: string; status: "draft" | "published" }> {
  const viewer = requireAdmin(viewerInput);
  if (!pillars.some((p) => p.slug === input.pillar)) throw new AppError("validation", "Selecciona un pilar editorial.", { pillar: "Pilar inválido." });
  const slug = slugify(input.slug || input.title);
  if (!slug) throw new AppError("validation", "La dirección del artículo no es válida.", { slug: "Usa letras y números." });
  if (parseArticleMarkdown(input.body).length === 0) throw new AppError("validation", "El artículo está vacío.", { body: "Escribe el contenido del artículo." });
  const db = await getDb();
  if (input.coverMediaId && !(await db.first(`SELECT 1 AS x FROM media WHERE id = ?`, input.coverMediaId))) {
    throw new AppError("validation", "La imagen de portada ya no existe.", { coverMediaId: "Elige otra imagen." });
  }
  const now = nowIso();
  const excerpt = input.excerpt.trim() || markdownToPlain(input.body).slice(0, 220);
  const existing = input.originalSlug ? await db.first<ArticleRow>(`SELECT * FROM articles WHERE slug = ?`, input.originalSlug) : null;
  if (input.originalSlug && !existing) throw new AppError("not_found", "El artículo ya no existe.");
  if (slug !== input.originalSlug && (await db.first(`SELECT 1 AS x FROM articles WHERE slug = ?`, slug))) {
    throw new AppError("conflict", "Ya existe un artículo con esa dirección.", { slug: "Elige otra dirección." });
  }
  const status = publish ? "published" : "draft";
  const publishedAt = publish ? (existing?.publishedAt ?? now) : (existing?.publishedAt ?? null);
  const values = [
    slug,
    input.title,
    excerpt,
    input.pillar,
    JSON.stringify(input.tags),
    input.body,
    input.coverMediaId,
    input.coverAlt,
    input.authorName,
    JSON.stringify(input.sources),
    input.featured,
    status,
    publishedAt,
  ];
  if (existing) {
    await db.run(
      `UPDATE articles SET slug = ?, title = ?, excerpt = ?, pillar = ?, tags = ?, body = ?, coverMediaId = ?, coverAlt = ?, authorName = ?, sources = ?, featured = ?, status = ?, publishedAt = ?, updatedAt = ?, updatedBy = ?
       WHERE slug = ?`,
      ...values,
      now,
      viewer.user.id,
      existing.slug,
    );
  } else {
    await db.run(
      `INSERT INTO articles (slug, title, excerpt, pillar, tags, body, coverMediaId, coverAlt, authorName, sources, featured, status, publishedAt, createdAt, updatedAt, updatedBy)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...values,
      now,
      now,
      viewer.user.id,
    );
  }
  return { slug, status };
}

export async function unpublishArticle(viewer: Viewer | null, slug: string): Promise<void> {
  requireAdmin(viewer);
  const db = await getDb();
  const res = await db.run(`UPDATE articles SET status = 'draft', updatedAt = ? WHERE slug = ?`, nowIso(), slug);
  if (res.changes !== 1) throw new AppError("not_found", "Artículo no encontrado.");
}

export async function deleteArticle(viewer: Viewer | null, slug: string): Promise<void> {
  requireAdmin(viewer);
  const db = await getDb();
  const res = await db.run(`DELETE FROM articles WHERE slug = ?`, slug);
  if (res.changes !== 1) throw new AppError("not_found", "Artículo no encontrado.");
}

/** Copia un artículo del código al panel para poder editarlo (queda como borrador). */
export async function importCodeArticle(viewer: Viewer | null, slug: string): Promise<void> {
  requireAdmin(viewer);
  const a = codeArticles.find((x) => x.slug === slug);
  if (!a) throw new AppError("not_found", "Artículo no encontrado.");
  const db = await getDb();
  if (await db.first(`SELECT 1 AS x FROM articles WHERE slug = ?`, slug)) return;
  const body = blocksToMarkdown(a.blocks);
  const now = nowIso();
  await db.run(
    `INSERT INTO articles (slug, title, excerpt, pillar, tags, body, coverMediaId, coverAlt, authorName, sources, featured, status, publishedAt, createdAt, updatedAt, updatedBy)
     VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, 'published', ?, ?, ?, ?)`,
    a.slug,
    a.title,
    a.excerpt,
    a.pillar,
    JSON.stringify(a.tags),
    body,
    a.author.name,
    JSON.stringify(a.sources),
    Boolean(a.featured),
    `${a.publishedAt}T12:00:00.000Z`,
    now,
    now,
    viewer!.user.id,
  );
}

function blocksToMarkdown(blocks: Article["blocks"]): string {
  return blocks
    .map((b) => {
      switch (b.type) {
        case "p":
          return b.text;
        case "h2":
          return `## ${b.text}`;
        case "h3":
          return `### ${b.text}`;
        case "ul":
          return b.items.map((i) => `- ${i}`).join("\n");
        case "ol":
          return b.items.map((i, n) => `${n + 1}. ${i}`).join("\n");
        case "quote":
          return [`> ${b.text}`, ...(b.cite ? [`> — ${b.cite}`] : [])].join("\n");
        case "callout":
          return `::: ${b.title}\n${b.text}\n:::`;
        case "figure":
          return `{{diagrama: ${b.visual} | ${b.caption}}}`;
        case "image":
          return `![${b.alt}](${b.src}${b.caption ? ` "${b.caption}"` : ""})`;
        case "youtube":
          return `https://www.youtube.com/watch?v=${b.videoId}`;
        case "social":
          return `[${b.label}](${b.url})`;
      }
    })
    .join("\n\n");
}
