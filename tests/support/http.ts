import { resetConfigForTests } from "@/server/config";
import { setRepositoriesForTests } from "@/server/repositories";

type Handler = (req: Request, ctx: { params: Promise<never> }) => Promise<Response>;

export async function call(handler: unknown, method: string, path: string, opts: { body?: unknown; raw?: string; params?: Record<string, string>; headers?: Record<string, string> } = {}) {
  const init: RequestInit = { method, headers: { ...(opts.headers ?? {}) } };
  const payload = opts.raw ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body));
  if (payload !== undefined) {
    (init.headers as Record<string, string>)["content-type"] = "application/json";
    (init.headers as Record<string, string>)["content-length"] = String(Buffer.byteLength(payload));
    init.body = payload;
  }
  const res = await (handler as Handler)(new Request(`http://localhost:3000${path}`, init), { params: Promise.resolve((opts.params ?? {}) as never) });
  const text = await res.text();
  let json: any; // eslint-disable-line @typescript-eslint/no-explicit-any -- test helper: response shape is asserted by each test
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status, json, text, headers: res.headers };
}

export function freshApp(env: Record<string, string | undefined> = {}) {
  for (const k of ["APP_MODE", "DATABASE_URL", "ENABLE_DATABASE_REHEARSALS", "REHEARSAL_DATABASE_URL", "AUTH_ENABLED"]) delete process.env[k];
  for (const [k, v] of Object.entries(env)) if (v !== undefined) process.env[k] = v;
  resetConfigForTests();
  setRepositoriesForTests(undefined);
}
