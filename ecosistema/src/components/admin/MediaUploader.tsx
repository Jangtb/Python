"use client";

import { useRef, useState } from "react";

export interface MediaItemClient {
  id: string;
  filename: string;
  url: string;
  alt: string;
  width: number | null;
  height: number | null;
  size: number;
}

const MAX_SIDE = 1600;
const MAX_BYTES = 950_000;

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Redimensiona y comprime en el navegador: las fotos de cámara (5–10 MB) quedan en ~200–500 KB. */
async function optimize(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  let scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  for (let attempt = 0; attempt < 5; attempt++) {
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Tu navegador no permite procesar imágenes.");
    ctx.drawImage(bitmap, 0, 0, width, height);
    for (const quality of [0.82, 0.72, 0.6]) {
      let blob = await toBlob(canvas, "image/webp", quality);
      // Algunos navegadores no generan WebP: se usa JPEG.
      if (!blob || blob.type !== "image/webp") blob = await toBlob(canvas, "image/jpeg", quality);
      if (blob && blob.size <= MAX_BYTES) return { blob, width, height };
    }
    scale *= 0.75;
  }
  throw new Error("No se pudo reducir la imagen a menos de 1 MB.");
}

export function MediaUploader({ onUploaded, label = "Subir imagen" }: { onUploaded: (item: MediaItemClient) => void; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "ok" | "error"; text?: string }>({ kind: "idle" });

  async function handle(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|heic|heif|gif)$/i.test(file.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
      setStatus({ kind: "error", text: "Elige una imagen JPG, PNG o WebP." });
      return;
    }
    setStatus({ kind: "busy", text: "Optimizando y subiendo…" });
    try {
      const { blob, width, height } = await optimize(file);
      const form = new FormData();
      form.set("file", blob, file.name);
      form.set("filename", file.name.replace(/\.[^.]+$/, ""));
      form.set("width", String(width));
      form.set("height", String(height));
      const res = await fetch("/api/admin/media", { method: "POST", body: form, credentials: "same-origin" });
      const data = (await res.json().catch(() => ({}))) as { item?: MediaItemClient; error?: string };
      if (!res.ok || !data.item) throw new Error(data.error ?? "No se pudo subir la imagen.");
      onUploaded(data.item);
      setStatus({ kind: "ok", text: `Imagen subida (${Math.round(blob.size / 1024)} KB, ${width}×${height}).` });
    } catch (error) {
      setStatus({ kind: "error", text: error instanceof Error ? error.message : "No se pudo subir la imagen." });
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="stack stack--sm">
      <label className="btn btn--secondary btn--sm" style={{ alignSelf: "flex-start", cursor: "pointer" }}>
        {status.kind === "busy" ? "Subiendo…" : label}
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          className="visually-hidden"
          disabled={status.kind === "busy"}
          onChange={(e) => handle(e.target.files)}
        />
      </label>
      <span role="status" aria-live="polite" className={`xsmall ${status.kind === "error" ? "field__error" : "muted"}`}>
        {status.text}
      </span>
    </div>
  );
}
