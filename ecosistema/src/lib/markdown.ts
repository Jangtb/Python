import type { ArticleBlock, VisualKey } from "@/content/types";
import { slugify } from "./text";

/**
 * Formato de escritura de artículos (subconjunto seguro de Markdown).
 * Nunca interpreta HTML: el resultado son bloques que React renderiza como texto.
 *
 *   ## Título de sección            ### Subtítulo
 *   Párrafo con **negrita**, *cursiva* y [enlaces](https://…)
 *   - elemento de lista             1. lista numerada
 *   > Cita                          > — Autor (última línea opcional)
 *   ::: Título del recuadro
 *   Texto destacado
 *   :::
 *   ![Texto alternativo](/media/ID "Leyenda opcional")
 *   https://www.youtube.com/watch?v=ID        (sola en una línea → video)
 *   {{diagrama: cloud-layers | Leyenda}}
 */

const VISUALS: VisualKey[] = [
  "network-request",
  "cloud-layers",
  "token-prediction",
  "auth-factors",
  "data-information",
  "energy-grid",
  "medallion",
  "governance-loop",
  "ecosystem",
];

/** Solo se aceptan imágenes del propio sitio o https. */
export function safeImageSrc(src: string): string | null {
  const s = src.trim();
  if (/^\/media\/[A-Za-z0-9-]+$/.test(s)) return s;
  if (/^https:\/\/[^\s"'<>]+$/i.test(s)) return s;
  return null;
}

export function youtubeId(line: string): string | null {
  const m = line
    .trim()
    .match(/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/watch\?(?:[^ ]*&)?v=|youtu\.be\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})(?:[&?#][^\s]*)?$/);
  return m ? m[1]! : null;
}

export function parseArticleMarkdown(source: string): ArticleBlock[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ArticleBlock[] = [];
  const usedIds = new Set<string>();
  let para: string[] = [];

  const flush = () => {
    if (para.length) blocks.push({ type: "p", text: para.join(" ") });
    para = [];
  };
  const uniqueId = (text: string) => {
    const base = slugify(text) || "seccion";
    let id = base;
    for (let n = 2; usedIds.has(id); n++) id = `${base}-${n}`;
    usedIds.add(id);
    return id;
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!;
    const line = raw.trim();

    if (line === "") {
      flush();
      continue;
    }

    let m: RegExpMatchArray | null;

    if ((m = line.match(/^###\s+(.+)$/))) {
      flush();
      blocks.push({ type: "h3", text: m[1]!.trim() });
      continue;
    }
    if ((m = line.match(/^##\s+(.+)$/))) {
      flush();
      const text = m[1]!.trim();
      blocks.push({ type: "h2", id: uniqueId(text), text });
      continue;
    }

    // Recuadro destacado
    if ((m = line.match(/^:::\s*(.*)$/))) {
      flush();
      const title = m[1]!.trim() || "Nota";
      const body: string[] = [];
      i++;
      while (i < lines.length && lines[i]!.trim() !== ":::") body.push(lines[i]!.trim()), i++;
      blocks.push({ type: "callout", title, text: body.filter(Boolean).join(" ") });
      continue;
    }

    // Diagrama editorial
    if ((m = line.match(/^\{\{\s*diagrama\s*:\s*([a-z-]+)\s*(?:\|\s*(.+?))?\s*\}\}$/i))) {
      flush();
      const key = m[1]!.toLowerCase() as VisualKey;
      if (VISUALS.includes(key)) blocks.push({ type: "figure", visual: key, caption: (m[2] ?? "").trim() });
      continue;
    }

    // Imagen sola en la línea
    if ((m = line.match(/^!\[([^\]]*)\]\(\s*([^\s)]+)(?:\s+"([^"]*)")?\s*\)$/))) {
      flush();
      const src = safeImageSrc(m[2]!);
      if (src) blocks.push({ type: "image", src, alt: m[1]!.trim(), caption: m[3]?.trim() || undefined });
      continue;
    }

    // Video de YouTube
    const yt = youtubeId(line);
    if (yt) {
      flush();
      blocks.push({ type: "youtube", videoId: yt, title: "Video" });
      continue;
    }

    // Listas
    if (/^[-*]\s+/.test(line) || /^\d+[.)]\s+/.test(line)) {
      flush();
      const ordered = /^\d+[.)]\s+/.test(line);
      const pattern = ordered ? /^\d+[.)]\s+/ : /^[-*]\s+/;
      const items: string[] = [];
      while (i < lines.length && pattern.test(lines[i]!.trim())) {
        items.push(lines[i]!.trim().replace(pattern, ""));
        i++;
      }
      i--;
      blocks.push({ type: ordered ? "ol" : "ul", items });
      continue;
    }

    // Citas
    if (line.startsWith(">")) {
      flush();
      const quote: string[] = [];
      while (i < lines.length && lines[i]!.trim().startsWith(">")) {
        quote.push(lines[i]!.trim().replace(/^>\s?/, ""));
        i++;
      }
      i--;
      const last = quote[quote.length - 1] ?? "";
      const citeMatch = last.match(/^(?:—|--)\s*(.+)$/);
      blocks.push({
        type: "quote",
        text: (citeMatch ? quote.slice(0, -1) : quote).join(" ").trim(),
        cite: citeMatch ? citeMatch[1]!.trim() : undefined,
      });
      continue;
    }

    para.push(line);
  }
  flush();
  return blocks;
}

/** Texto plano (para resúmenes y tiempo de lectura). */
export function markdownToPlain(source: string): string {
  return source
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#>*_`]|:::|\{\{[^}]*\}\}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
