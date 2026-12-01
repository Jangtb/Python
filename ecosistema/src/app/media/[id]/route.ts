import { getMediaFile } from "@/server/services/media";

export const dynamic = "force-dynamic";

/** Sirve las imágenes subidas desde /admin. Los identificadores son únicos: caché inmutable. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const file = await getMediaFile(id);
  if (!file) return new Response("Imagen no encontrada", { status: 404 });
  return new Response(file.bytes as Uint8Array<ArrayBuffer>, {
    headers: {
      "Content-Type": file.contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
