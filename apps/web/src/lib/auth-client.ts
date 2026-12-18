/**
 * Same-origin calls to Better Auth (/api/auth/*). Its errors look like { code, message }; only that message is shown.
 * The session is an HttpOnly cookie the browser sends by itself: no token ever passes through this code.
 */
export type AuthReply<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

export async function authPost<T = Record<string, unknown>>(path: string, body: unknown): Promise<AuthReply<T>> {
  try {
    const res = await fetch(`/api/auth${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = (await res.json().catch(() => null)) as (T & { message?: string; error?: { message?: string } }) | null;
    if (res.ok) return { ok: true, data: (json ?? {}) as T };
    return { ok: false, status: res.status, message: json?.message ?? json?.error?.message ?? (res.status === 429 ? "Too many attempts. Wait a minute and try again." : "That did not work. Check your details and try again.") };
  } catch {
    return { ok: false, status: 0, message: "Could not reach the server. Check your connection and try again." };
  }
}
