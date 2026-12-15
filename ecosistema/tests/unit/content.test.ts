import { DatabaseSync } from "node:sqlite";
import { beforeAll, describe, expect, it } from "vitest";
import { nodeSqliteAdapter, type SqlDb } from "@/server/db/sql";
import { parseArticleMarkdown, safeImageSrc, youtubeId } from "@/lib/markdown";
import { profileContentSchema } from "@/validation/schemas";

process.env.SEED_DEMO = "false";
process.env.ADMIN_EMAILS = "editora@example.com";

const dbModule = await import("@/server/db");
const accounts = await import("@/server/services/accounts");
const articles = await import("@/server/services/articles");
const media = await import("@/server/services/media");
const profile = await import("@/server/services/profile");
const { contentSource } = await import("@/server/content");

type Viewer = NonNullable<Awaited<ReturnType<typeof accounts.viewerFromSessionToken>>>;
let db: SqlDb;
let admin: Viewer;
let member: Viewer;

async function login(email: string, handle: string): Promise<Viewer> {
  await accounts.registerAccount({ displayName: handle, handle, email });
  const mail = await db.first<{ body: string }>(`SELECT body FROM outbox WHERE recipient = ? ORDER BY rowid DESC LIMIT 1`, email);
  const token = decodeURIComponent(mail!.body.match(/acceder\?token=([^\s&]+)/)![1]!);
  const { token: session } = await accounts.createSession(await accounts.consumeLoginLink(token));
  return (await accounts.viewerFromSessionToken(session))!;
}

// PNG 1×1 válido
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));

beforeAll(async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  dbModule.__setDbForTests(nodeSqliteAdapter(sqlite));
  db = await dbModule.getDb();
  admin = await login("editora@example.com", "editora");
  member = await login("lector@example.com", "lector");
});

const base = {
  originalSlug: null,
  slug: "",
  title: "Mi primer artículo desde el panel",
  excerpt: "",
  pillar: "tecnologia-en-nuestra-vida",
  tags: ["prueba"],
  body: "## Introducción\n\nTexto con **negrita**.\n\n- uno\n- dos",
  coverMediaId: null,
  coverAlt: "",
  authorName: "Editora",
  sources: [{ title: "Fuente", publisher: "Editorial", url: "https://ejemplo.cl" }],
  featured: false,
};

describe("formato de escritura", () => {
  it("convierte títulos, listas, citas, recuadros, imágenes, videos y diagramas", () => {
    const blocks = parseArticleMarkdown(
      [
        "## Sección uno",
        "Párrafo en",
        "dos líneas.",
        "",
        "## Sección uno",
        "1. a",
        "2. b",
        "> Cita",
        "> — Autora",
        "::: Ojo",
        "Importante",
        ":::",
        '![Gráfico](/media/abc-123 "Leyenda")',
        "https://youtu.be/dQw4w9WgXcQ",
        "{{diagrama: cloud-layers | Capas}}",
      ].join("\n"),
    );
    expect(blocks.map((b) => b.type)).toEqual(["h2", "p", "h2", "ol", "quote", "callout", "image", "youtube", "figure"]);
    expect(blocks[1]).toEqual({ type: "p", text: "Párrafo en dos líneas." });
    expect((blocks[2] as { id: string }).id).toBe("seccion-uno-2");
    expect(blocks[4]).toMatchObject({ text: "Cita", cite: "Autora" });
    expect(blocks[6]).toMatchObject({ src: "/media/abc-123", alt: "Gráfico", caption: "Leyenda" });
  });

  it("no acepta HTML ni imágenes de orígenes inseguros", () => {
    expect(safeImageSrc("javascript:alert(1)")).toBeNull();
    expect(safeImageSrc("http://inseguro.cl/a.png")).toBeNull();
    // No se convierte en imagen: queda como texto plano (y RichText no enlaza esquemas javascript:).
    expect(parseArticleMarkdown("![x](javascript:alert(1))").some((b) => b.type === "image")).toBe(false);
    expect(parseArticleMarkdown("![x](javascript:void)")).toEqual([]);
    expect(parseArticleMarkdown("<script>alert(1)</script>")).toEqual([{ type: "p", text: "<script>alert(1)</script>" }]);
    expect(youtubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://evil.com/watch?v=dQw4w9WgXcQ")).toBeNull();
  });
});

describe("artículos desde el panel", () => {
  it("solo administración puede crear artículos", async () => {
    await expect(articles.saveArticle(member, base, true)).rejects.toThrow("Solo administración");
  });

  it("un borrador no es público; al publicarlo aparece en el listado", async () => {
    const { slug, status } = await articles.saveArticle(admin, base, false);
    expect(slug).toBe("mi-primer-articulo-desde-el-panel");
    expect(status).toBe("draft");
    expect(await contentSource.getArticle(slug, null)).toBeNull();
    expect(await contentSource.getArticle(slug, member)).toBeNull();
    expect((await contentSource.getArticle(slug, admin))?.title).toBe(base.title);
    expect((await contentSource.listArticles()).some((a) => a.slug === slug)).toBe(false);

    await articles.saveArticle(admin, { ...base, originalSlug: slug }, true);
    const list = await contentSource.listArticles();
    const art = list.find((a) => a.slug === slug)!;
    expect(art.origin).toBe("admin");
    expect(art.excerpt).toContain("Introducción");
    expect(art.blocks[0]).toMatchObject({ type: "h2", text: "Introducción" });
  });

  it("valida pilar, dirección duplicada y portada inexistente", async () => {
    await expect(articles.saveArticle(admin, { ...base, pillar: "otro" }, false)).rejects.toThrow("pilar");
    await expect(articles.saveArticle(admin, base, false)).rejects.toThrow("Ya existe");
    await expect(articles.saveArticle(admin, { ...base, slug: "con-portada", coverMediaId: "no-existe" }, false)).rejects.toThrow("portada");
  });

  it("editar un artículo original lo copia al panel y su versión del panel manda", async () => {
    const slug = "que-pasa-cuando-abres-una-pagina-web";
    await articles.importCodeArticle(admin, slug);
    const editable = (await articles.getArticleForEdit(admin, slug))!;
    expect(editable.body).toContain("## 1. De un nombre a una dirección");
    await articles.saveArticle(admin, { ...base, ...editable, originalSlug: slug, title: "Título corregido", coverMediaId: null }, true);
    expect((await contentSource.getArticle(slug, null))?.title).toBe("Título corregido");
    // Despublicar oculta también la versión original.
    await articles.unpublishArticle(admin, slug);
    expect(await contentSource.getArticle(slug, null)).toBeNull();
    // Eliminar vuelve a mostrar la original.
    await articles.deleteArticle(admin, slug);
    expect((await contentSource.getArticle(slug, null))?.origin).toBe("code");
  });
});

describe("imágenes y perfil", () => {
  it("guarda imágenes válidas, rechaza las que no lo son y las sirve", async () => {
    await expect(media.saveMedia(member, { filename: "x", bytes: PNG, width: 1, height: 1, alt: "" })).rejects.toThrow("Solo administración");
    await expect(media.saveMedia(admin, { filename: "x", bytes: new TextEncoder().encode("<svg onload=alert(1)>"), width: 1, height: 1, alt: "" })).rejects.toThrow("Formato");
    const item = await media.saveMedia(admin, { filename: "foto.png", bytes: PNG, width: 1, height: 1, alt: "Un punto" });
    const file = (await media.getMediaFile(item.id))!;
    expect(file.contentType).toBe("image/png");
    expect(Array.from(file.bytes)).toEqual(Array.from(PNG));
  });

  it("no permite borrar una imagen en uso", async () => {
    const item = await media.saveMedia(admin, { filename: "portada.png", bytes: PNG, width: 1, height: 1, alt: "" });
    await articles.saveArticle(admin, { ...base, slug: "con-imagen", title: "Artículo con imagen", coverMediaId: item.id }, true);
    await expect(media.deleteMedia(admin, item.id)).rejects.toThrow("en uso");
    expect((await contentSource.getArticle("con-imagen", null))?.cover?.src).toBe(`/media/${item.id}`);
  });

  it("el perfil editado reemplaza los textos provisionales", async () => {
    const before = await profile.getProfile();
    expect(before.provisional).toContain("name");
    const photo = await media.saveMedia(admin, { filename: "retrato.png", bytes: PNG, width: 1, height: 1, alt: "" });
    await profile.saveProfile(admin, {
      name: "Javiera Tapia",
      location: "Santiago, Chile",
      photoMediaId: photo.id,
      stack: ["SQL"],
      timeline: [{ period: "2020 – hoy", role: "Arquitecta", organization: "Org", summary: "…" }],
    });
    const after = await profile.getProfile();
    expect(after.name).toBe("Javiera Tapia");
    expect(after.photoUrl).toBe(`/media/${photo.id}`);
    expect(after.provisional).toEqual(["shortBio"]);
    await expect(profile.saveProfile(member, { name: "x" })).rejects.toThrow("Solo administración");
  });
});

describe("perfil ampliado: cifras, especialidades, proyectos, metodologías y herramientas", () => {
  const form = (lists: Record<string, unknown>) => ({
    name: "Javiera Tapia",
    ...Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, JSON.stringify(v)])),
  });

  it("valida las listas, descarta filas vacías y normaliza etiquetas", () => {
    const parsed = profileContentSchema.parse(
      form({
        metrics: [{ value: "30+", label: "proyectos" }, { value: "", label: "" }],
        areaYears: [{ area: "Ingeniería de datos", years: "8.5" }, { area: "", years: 3 }],
        projects: [
          { title: "Plataforma regulatoria", sector: "Banca", methodologies: ["Kimball", "Kimball", ""], tools: ["Databricks"], featured: true },
          { title: "" },
        ],
        methodologies: [{ name: "DAMA-DMBOK", description: "Marco de gobierno" }],
        toolGroups: [{ category: "Cloud", items: ["Azure", "AWS"] }],
        timeline: [{ period: "2021 – hoy", role: "Arquitecta" }],
      }),
    );
    expect(parsed.metrics).toEqual([{ value: "30+", label: "proyectos" }]);
    expect(parsed.areaYears).toEqual([{ area: "Ingeniería de datos", years: 8.5 }]);
    expect(parsed.projects).toHaveLength(1);
    expect(parsed.projects[0]).toMatchObject({ title: "Plataforma regulatoria", client: "", methodologies: ["Kimball"], featured: true });
    expect(parsed.timeline[0]).toEqual({ period: "2021 – hoy", role: "Arquitecta", organization: "", summary: "" });
  });

  it("rechaza JSON inválido, demasiados elementos y años fuera de rango", () => {
    expect(profileContentSchema.safeParse({ metrics: "{no es json" }).success).toBe(false);
    expect(profileContentSchema.safeParse(form({ metrics: Array.from({ length: 9 }, () => ({ value: "1", label: "x" })) })).success).toBe(false);
    expect(profileContentSchema.safeParse(form({ areaYears: [{ area: "X", years: 99 }] })).success).toBe(false);
    expect(profileContentSchema.safeParse(form({ projects: [{ title: "x".repeat(141) }] })).success).toBe(false);
  });

  it("guarda y devuelve todas las secciones; sin datos, las listas quedan vacías", async () => {
    const empty = await profile.getProfile();
    // El perfil guardado en la prueba anterior no incluía las secciones nuevas.
    expect(empty.metrics).toEqual([]);
    expect(empty.projects).toEqual([]);
    const data = profileContentSchema.parse(
      form({
        metrics: [{ value: "12+", label: "años en tecnología" }],
        areaYears: [{ area: "Data Governance", years: 5 }],
        projects: [{ title: "Gobierno de datos corporativo", sector: "Retail", results: "Glosario con 200 términos", tools: ["Purview"] }],
        methodologies: [{ name: "Data Mesh", description: "" }],
        toolGroups: [{ category: "Gobierno", items: ["Purview"] }],
        timeline: [],
      }),
    );
    await profile.saveProfile(admin, data);
    const after = await profile.getProfile();
    expect(after.metrics).toEqual([{ value: "12+", label: "años en tecnología" }]);
    expect(after.projects[0]!.results).toBe("Glosario con 200 términos");
    expect(after.toolGroups[0]!.items).toEqual(["Purview"]);
    // Con grupos de herramientas, la lista simple deja de ser provisional y se deriva de ellos.
    expect(after.provisional).not.toContain("stack");
    expect(after.stack).toEqual(["Purview"]);
    await expect(profile.saveProfile(member, data)).rejects.toThrow("Solo administración");
  });
});

