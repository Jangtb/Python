"use client";

import { useActionState, useState } from "react";
import { ActionButton } from "@/components/forms/ActionButton";
import { idleState } from "@/lib/action-state";
import { deleteMediaAction, updateMediaAltAction } from "@/server/actions/content";
import { MediaUploader, type MediaItemClient } from "./MediaUploader";

function AltForm({ item }: { item: MediaItemClient }) {
  const [state, action, pending] = useActionState(updateMediaAltAction, idleState);
  return (
    <form action={action} className="stack stack--sm">
      <input type="hidden" name="id" value={item.id} />
      <label className="visually-hidden" htmlFor={`alt-${item.id}`}>
        Descripción de la imagen
      </label>
      <input id={`alt-${item.id}`} name="alt" className="input" defaultValue={item.alt} placeholder="Describe la imagen" style={{ minHeight: 36, fontSize: "0.85rem" }} />
      <button type="submit" className="text-button" disabled={pending} style={{ alignSelf: "flex-start" }}>
        {pending ? "Guardando…" : "Guardar descripción"}
      </button>
      {state.message && <span className={`xsmall ${state.status === "error" ? "field__error" : "muted"}`}>{state.message}</span>}
    </form>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="text-button"
      onClick={async () => {
        await navigator.clipboard.writeText(text).catch(() => undefined);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? "¡Copiado!" : "Copiar para artículo"}
    </button>
  );
}

export function MediaLibrary({ initial }: { initial: MediaItemClient[] }) {
  const [items, setItems] = useState(initial);
  return (
    <div className="stack stack--lg">
      <div className="panel stack stack--sm">
        <strong className="small">Subir imágenes</strong>
        <span className="xsmall muted">JPG, PNG o WebP. Se optimizan automáticamente (máx. 1.600 px de lado y menos de 1 MB) antes de subirse.</span>
        <MediaUploader onUploaded={(item) => setItems((list) => [item, ...list])} />
      </div>
      {items.length === 0 ? (
        <p className="muted small">Aún no hay imágenes.</p>
      ) : (
        <ul role="list" className="media-grid">
          {items.map((m) => (
            <li key={m.id} className="media-card">
              <a href={m.url} target="_blank" rel="noopener" className="media-card__img">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.url} alt={m.alt || m.filename} loading="lazy" />
              </a>
              <div className="stack stack--sm" style={{ padding: "0.75rem" }}>
                <span className="xsmall muted">
                  {m.filename} · {Math.round(m.size / 1024)} KB{m.width ? ` · ${m.width}×${m.height}` : ""}
                </span>
                <AltForm item={m} />
                <div className="cluster" style={{ ["--cluster-gap" as string]: "0.5rem" }}>
                  <CopyButton text={`![${m.alt || "Describe la imagen"}](${m.url})`} />
                  <ActionButton action={deleteMediaAction} fields={{ id: m.id }} className="text-button" confirm="¿Eliminar esta imagen?">
                    Eliminar
                  </ActionButton>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
