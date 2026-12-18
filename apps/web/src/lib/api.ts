/** Client-side fetch wrapper for the JSON envelope. Throws ApiError with the server's safe message. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<{ data: T; meta?: Record<string, unknown> }> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? "GET",
      headers: init.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError("NETWORK", "Could not reach the server. Check your connection and try again.", 0);
  }
  let json: { data?: T; meta?: Record<string, unknown>; error?: { code: string; message: string; details?: unknown } } | undefined;
  try {
    json = await res.json();
  } catch {
    /* non-JSON body */
  }
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full navigation on purpose: the session cookie changed, so the router cache must be dropped
  if (res.status === 401 && typeof window !== "undefined" && window.location.pathname !== "/login") window.location.assign("/login");
  if (!res.ok || json?.error) throw new ApiError(json?.error?.code ?? "HTTP_ERROR", json?.error?.message ?? `Request failed (${res.status}).`, res.status, json?.error?.details);
  return { data: json?.data as T, meta: json?.meta };
}
