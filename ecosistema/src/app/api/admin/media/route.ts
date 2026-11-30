import { NextResponse } from "next/server";
import { getViewer } from "@/server/auth/session";
import { isAppError } from "@/server/errors";
import { saveMedia } from "@/server/services/media";

export const dynamic = "force-dynamic";

/** Subida de imágenes (solo administración). Exige mismo origen para evitar CSRF. */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) {
    return NextResponse.json({ error: "Origen no permitido." }, { status: 403 });
  }
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof Blob)) return NextResponse.json({ error: "No se recibió ninguna imagen." }, { status: 400 });
    const num = (v: FormDataEntryValue | null) => (typeof v === "string" && /^\d{1,5}$/.test(v) ? Number(v) : null);
    const item = await saveMedia(await getViewer(), {
      filename: typeof form.get("filename") === "string" ? (form.get("filename") as string) : "imagen",
      bytes: new Uint8Array(await file.arrayBuffer()),
      width: num(form.get("width")),
      height: num(form.get("height")),
      alt: typeof form.get("alt") === "string" ? (form.get("alt") as string) : "",
    });
    return NextResponse.json({ item });
  } catch (error) {
    if (isAppError(error)) {
      const status = error.code === "forbidden" ? 403 : error.code === "validation" ? 400 : 409;
      return NextResponse.json({ error: error.userMessage }, { status });
    }
    console.error("[media] Error al subir:", error);
    return NextResponse.json({ error: "No se pudo subir la imagen." }, { status: 500 });
  }
}
