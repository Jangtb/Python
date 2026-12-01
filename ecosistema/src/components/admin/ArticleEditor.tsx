"use client";

import Link from "next/link";
import { useActionState, useMemo, useRef, useState } from "react";
import { pillars } from "@/content/dcd";
import { ArticleBody } from "@/components/editorial/ArticleBody";
import { useFormStatus } from "react-dom";
import { Field, FormStatus, valueOf } from "@/components/forms/fields";
import { idleState } from "@/lib/action-state";
import { parseArticleMarkdown } from "@/lib/markdown";
import { slugify } from "@/lib/text";
import { saveArticleAction } from "@/server/actions/content";
import { MediaPicker } from "./MediaPicker";
import { MediaUploader, type MediaItemClient } from "./MediaUploader";

export interface ArticleEditorDefaults {
  originalSlug: string | null;
  slug: string;
  title: string;
  excerpt: string;
  pillar: string;
  tags: string;
  body: string;
  coverMediaId: string | null;
  coverAlt: string;
  authorName: string;
  sources: string;
  featured: boolean;
  status: "draft" | "published" | "new";
}

const TOOLS: { label: string; title: string; before: string; after?: string; block?: boolean; placeholder: string }[] = [
  { label: "Título", title: "Título de sección", before: "## ", block: true, placeholder: "Título de la sección" },
  { label: "Subtítulo", title: "Subtítulo", before: "### ", block: true, placeholder: "Subtítulo" },
  { label: "B", title: "Negrita", before: "**", after: "**", placeholder: "texto en negrita" },
  { label: "I", title: "Cursiva", before: "*", after: "*", placeholder: "texto en cursiva" },
  { label: "Enlace", title: "Enlace", before: "[", after: "](https://)", placeholder: "texto del enlace" },
  { label: "Lista", title: "Lista", before: "- ", block: true, placeholder: "elemento" },
  { label: "Cita", title: "Cita", before: "> ", block: true, placeholder: "cita" },
  { label: "Recuadro", title: "Recuadro destacado", before: "::: Título del recuadro\n", after: "\n:::", block: true, placeholder: "Texto destacado" },
  { label: "Video", title: "Video de YouTube", before: "", block: true, placeholder: "https://www.youtube.com/watch?v=" },
];

export function ArticleEditor({ defaults, media: initialMedia }: { defaults: ArticleEditorDefaults; media: MediaItemClient[] }) {
  const [state, action] = useActionState(saveArticleAction, idleState);
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [media, setMedia] = useState(initialMedia);
  const [title, setTitle] = useState(valueOf(state, "title", defaults.title));
  const [slug, setSlug] = useState(defaults.slug);
  const [slugTouched, setSlugTouched] = useState(Boolean(defaults.originalSlug));
  const [body, setBody] = useState(defaults.body);
  const [cover, setCover] = useState<string | null>(defaults.coverMediaId);
  const [showBodyMedia, setShowBodyMedia] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const e = state.fieldErrors ?? {};
  const blocks = useMemo(() => parseArticleMarkdown(body), [body]);
  const words = useMemo(() => body.trim().split(/\s+/).filter(Boolean).length, [body]);
  const coverItem = media.find((m) => m.id === cover);

  function insert(before: string, after = "", placeholder = "", block = false) {
    const el = bodyRef.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: en, value } = el;
    const selected = value.slice(s, en) || placeholder;
    const prefix = block && s > 0 && value[s - 1] !== "\n" ? "\n\n" : "";
    const next = value.slice(0, s) + prefix + before + selected + after + (block ? "\n" : "") + value.slice(en);
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
      const start = s + prefix.length + before.length;
      el.setSelectionRange(start, start + selected.length);
    });
  }

  return (
    <form action={action} className="form" noValidate>
      <input type="hidden" name="originalSlug" value={defaults.originalSlug ?? ""} />
      <input type="hidden" name="coverMediaId" value={cover ?? ""} />
      <FormStatus state={state} />

      <Field id="title" label="Título" error={e.title}>
        {(aria) => (
          <input
            {...aria}
            name="title"
            className="input"
            required
            value={title}
            onChange={(ev) => {
              setTitle(ev.target.value);
              if (!slugTouched) setSlug(slugify(ev.target.value));
            }}
          />
        )}
      </Field>

      <div className="form__row form__row--2">
        <Field id="slug" label="Dirección (URL)" hint={`/datos-con-datos/articulos/${slug || "…"}`} error={e.slug}>
          {(aria) => (
            <input
              {...aria}
              name="slug"
              className="input"
              value={slug}
              onChange={(ev) => {
                setSlugTouched(true);
                setSlug(slugify(ev.target.value));
              }}
            />
          )}
        </Field>
        <Field id="pillar" label="Pilar editorial" error={e.pillar}>
          {(aria) => (
            <select {...aria} name="pillar" className="select" defaultValue={valueOf(state, "pillar", defaults.pillar)} required>
              <option value="" disabled>
                Selecciona…
              </option>
              {pillars.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <Field id="excerpt" label="Resumen" optional hint="Aparece en las tarjetas y en buscadores. Si lo dejas vacío, se toma el inicio del texto." error={e.excerpt}>
        {(aria) => <textarea {...aria} name="excerpt" className="textarea" rows={2} maxLength={300} style={{ minHeight: 70 }} defaultValue={valueOf(state, "excerpt", defaults.excerpt)} />}
      </Field>

      {/* Portada */}
      <fieldset className="panel stack" style={{ margin: 0 }}>
        <legend className="field__label">Imagen de portada</legend>
        {coverItem ? (
          <div className="cluster" style={{ alignItems: "flex-start" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={coverItem.url} alt="" style={{ width: 200, borderRadius: 10, border: "1px solid var(--border)" }} />
            <div className="stack stack--sm" style={{ flex: "1 1 240px" }}>
              <Field id="coverAlt" label="Descripción de la imagen" hint="Para personas que usan lector de pantalla. Ej.: «Centro de datos con servidores iluminados»." error={e.coverAlt}>
                {(aria) => <input {...aria} name="coverAlt" className="input" defaultValue={valueOf(state, "coverAlt", defaults.coverAlt || coverItem.alt)} />}
              </Field>
              <button type="button" className="text-button" onClick={() => setCover(null)}>
                Quitar portada
              </button>
            </div>
          </div>
        ) : (
          <p className="xsmall muted">Sin portada: se mostrará un diagrama genérico. Elige una imagen o sube una nueva.</p>
        )}
        <MediaUploader
          label="Subir nueva portada"
          onUploaded={(item) => {
            setMedia((m) => [item, ...m]);
            setCover(item.id);
          }}
        />
        <details className="disclosure">
          <summary className="text-button">Elegir de la biblioteca ({media.length})</summary>
          <div style={{ marginTop: "0.75rem" }}>
            <MediaPicker items={media} selectedId={cover} onSelect={(m) => setCover(m.id)} />
          </div>
        </details>
      </fieldset>

      {/* Contenido */}
      <div className="field">
        <div className="cluster" style={{ justifyContent: "space-between" }}>
          <span className="field__label" id="body-label">
            Contenido
          </span>
          <div className="tabs" role="tablist" style={{ margin: 0, border: 0 }}>
            <button type="button" role="tab" aria-selected={tab === "write"} className={`editor-tab${tab === "write" ? " is-active" : ""}`} onClick={() => setTab("write")}>
              Escribir
            </button>
            <button type="button" role="tab" aria-selected={tab === "preview"} className={`editor-tab${tab === "preview" ? " is-active" : ""}`} onClick={() => setTab("preview")}>
              Vista previa
            </button>
          </div>
        </div>

        <div hidden={tab !== "write"} className="stack stack--sm">
          <div className="editor-toolbar" role="toolbar" aria-label="Formato">
            {TOOLS.map((t) => (
              <button key={t.label} type="button" className="editor-tool" title={t.title} onClick={() => insert(t.before, t.after, t.placeholder, t.block)}>
                {t.label}
              </button>
            ))}
            <button type="button" className="editor-tool" title="Insertar imagen" onClick={() => setShowBodyMedia((v) => !v)} aria-expanded={showBodyMedia}>
              Imagen
            </button>
          </div>
          {showBodyMedia && (
            <div className="panel stack stack--sm">
              <span className="xsmall muted">Elige una imagen para insertarla donde está el cursor, o sube una nueva.</span>
              <MediaUploader
                onUploaded={(item) => {
                  setMedia((m) => [item, ...m]);
                  insert(`![${item.alt || "Describe la imagen"}](${item.url} "Leyenda opcional")`, "", "", true);
                  setShowBodyMedia(false);
                }}
              />
              <MediaPicker
                items={media}
                onSelect={(item) => {
                  insert(`![${item.alt || "Describe la imagen"}](${item.url} "Leyenda opcional")`, "", "", true);
                  setShowBodyMedia(false);
                }}
              />
            </div>
          )}
          <textarea
            ref={bodyRef}
            id="body"
            name="body"
            aria-labelledby="body-label"
            aria-describedby="body-help"
            aria-invalid={e.body ? true : undefined}
            className="textarea editor-textarea"
            value={body}
            onChange={(ev) => setBody(ev.target.value)}
            rows={22}
          />
          {e.body && <span className="field__error">{e.body}</span>}
          <details className="disclosure" id="body-help">
            <summary className="text-button">Guía rápida de formato · {words} palabras · ~{Math.max(1, Math.round(words / 220))} min de lectura</summary>
            <pre className="editor-help">{`## Título de sección        ### Subtítulo
Texto con **negrita**, *cursiva* y [un enlace](https://ejemplo.cl)

- elemento de lista          1. lista numerada
> Una cita
> — Autor de la cita

::: Título del recuadro
Texto destacado en un recuadro azul.
:::

![Descripción de la imagen](/media/ID "Leyenda opcional")
https://www.youtube.com/watch?v=XXXXXXXXXXX   ← sola en una línea = video
{{diagrama: cloud-layers | Leyenda}}          ← diagramas del sitio

Deja una línea en blanco entre párrafos.`}</pre>
          </details>
        </div>

        <div hidden={tab !== "preview"} className="panel editor-preview" aria-live="polite">
          {blocks.length ? <ArticleBody blocks={blocks} /> : <p className="muted">Escribe algo para ver la vista previa.</p>}
        </div>
      </div>

      <div className="form__row form__row--2">
        <Field id="tags" label="Etiquetas" optional hint="Hasta 5, separadas por coma." error={e.tags}>
          {(aria) => <input {...aria} name="tags" className="input" defaultValue={valueOf(state, "tags", defaults.tags)} />}
        </Field>
        <Field id="authorName" label="Autor" error={e.authorName}>
          {(aria) => <input {...aria} name="authorName" className="input" defaultValue={valueOf(state, "authorName", defaults.authorName)} />}
        </Field>
      </div>

      <Field id="sources" label="Fuentes consultadas" optional hint="Una por línea: Título | Editorial o autor | https://enlace | Año" error={e.sources}>
        {(aria) => <textarea {...aria} name="sources" className="textarea" rows={4} style={{ minHeight: 100 }} defaultValue={valueOf(state, "sources", defaults.sources)} />}
      </Field>

      <label className="check">
        <input type="checkbox" name="featured" defaultChecked={defaults.featured} />
        <span>Destacar en la portada de Datos con Datos</span>
      </label>

      <div className="cluster rule-top">
        <IntentButtons published={defaults.status === "published"} />
        {defaults.originalSlug && (
          <Link href={`/datos-con-datos/articulos/${defaults.originalSlug}`} target="_blank" className="link-arrow small">
            Ver en el sitio ↗
          </Link>
        )}
      </div>
    </form>
  );
}

function IntentButtons({ published }: { published: boolean }) {
  const { pending } = useFormStatus();
  return (
    <>
      <button type="submit" name="intent" value="draft" className="btn btn--secondary" disabled={pending}>
        {published ? "Pasar a borrador" : "Guardar borrador"}
      </button>
      <button type="submit" name="intent" value="publish" className="btn btn--accent" disabled={pending}>
        {pending ? "Guardando…" : published ? "Guardar cambios" : "Publicar"}
      </button>
    </>
  );
}
