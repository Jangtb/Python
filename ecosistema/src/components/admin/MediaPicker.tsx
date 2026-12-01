"use client";

import type { MediaItemClient } from "./MediaUploader";

/** Cuadrícula para elegir una imagen de la biblioteca. */
export function MediaPicker({
  items,
  selectedId,
  onSelect,
  emptyText = "Aún no hay imágenes. Sube la primera.",
}: {
  items: MediaItemClient[];
  selectedId?: string | null;
  onSelect: (item: MediaItemClient) => void;
  emptyText?: string;
}) {
  if (!items.length) return <p className="xsmall muted">{emptyText}</p>;
  return (
    <ul role="list" className="media-grid media-grid--compact">
      {items.map((m) => (
        <li key={m.id}>
          <button
            type="button"
            className="media-thumb"
            aria-pressed={selectedId === m.id}
            onClick={() => onSelect(m)}
            title={m.alt || m.filename}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={m.url} alt={m.alt || m.filename} loading="lazy" />
          </button>
        </li>
      ))}
    </ul>
  );
}
