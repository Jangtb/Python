import "server-only";

/**
 * Criptografía con WebCrypto (nativa en Cloudflare Workers y en Node).
 * No se almacenan contraseñas: el acceso es por enlace de un solo uso,
 * de modo que solo se necesitan tokens aleatorios y su hash SHA-256.
 */

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Token aleatorio de 256 bits para enlaces y cookies (se entrega en claro, se guarda su hash). */
export function createToken(bytes = 32): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const uuid = () => crypto.randomUUID();
