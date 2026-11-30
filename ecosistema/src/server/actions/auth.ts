"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/lib/action-state";
import { assertHuman, rateLimit, verifyTurnstile } from "@/server/antispam";
import { clientIp, endSession, getViewer, safeNext, startSession } from "@/server/auth/session";
import { AppError } from "@/server/errors";
import { consumeLoginLink, registerAccount, requestLoginLink, updateProfile } from "@/server/services/accounts";
import { loginSchema, profileSchema, registerSchema } from "@/validation/schemas";
import { runAction } from "./run";

/** El enlace de acceso conserva la página a la que la persona quería volver. */
function withNext(link: string | undefined, next: string): string | undefined {
  if (!link || next === "/comunidad") return link;
  return `${link}&next=${encodeURIComponent(next)}`;
}

export async function registerAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, registerSchema, async (data, raw) => {
    assertHuman(raw);
    const ip = await clientIp();
    await rateLimit(`register:${ip ?? "unknown"}`, 5, 60 * 60_000);
    await verifyTurnstile(raw, ip);
    const { devLink } = await registerAccount(data);
    return {
      message: `Cuenta creada. Te enviamos un enlace a ${data.email}: ábrelo para confirmar tu correo y entrar.`,
      devLink: withNext(devLink, safeNext(raw.next)),
    };
  });
}

export async function requestLoginAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, loginSchema, async (data, raw) => {
    assertHuman(raw);
    const ip = await clientIp();
    await rateLimit(`login:${ip ?? "unknown"}`, 20, 15 * 60_000);
    await rateLimit(`login:${data.email}`, 5, 15 * 60_000);
    const { devLink } = await requestLoginLink(data.email);
    return {
      message: `Si ${data.email} tiene una cuenta, te enviamos un enlace para entrar. Es válido por 30 minutos.`,
      devLink: withNext(devLink, safeNext(raw.next)),
    };
  });
}

/** Se entra con POST (botón) y no al abrir el enlace: los escáneres de correo no consumen el token. */
export async function consumeLoginAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let next = "/comunidad";
  const state = await runAction(formData, null, async (_data, raw) => {
    if (!raw.token) throw new AppError("validation", "Enlace inválido.");
    const userId = await consumeLoginLink(raw.token);
    await startSession(userId);
    next = safeNext(raw.next);
  });
  if (state.status === "success") {
    revalidatePath("/", "layout");
    redirect(next);
  }
  return state;
}

export async function logoutAction(): Promise<void> {
  await endSession();
  revalidatePath("/", "layout");
  redirect("/");
}

export async function updateProfileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return runAction(formData, profileSchema, async (data) => {
    const viewer = await getViewer();
    if (!viewer) throw new AppError("unauthenticated", "Tu sesión expiró. Ingresa nuevamente.");
    await updateProfile(viewer.user.id, data);
    revalidatePath(`/comunidad/miembros/${viewer.profile.handle}`);
    revalidatePath("/cuenta/perfil");
    return { message: "Perfil actualizado." };
  });
}
