import "server-only";
import { getConfig } from "./config";
import { AppError } from "./http/errors";

export const DEMO_USER_ID = "00000000-0000-4000-8000-000000000001";

export interface Actor {
  id: string;
  kind: "demo" | "user";
  name: string;
}

/**
 * The single seam for identity. Every service takes an Actor and every repository scopes by
 * `actor.id`, so enabling Better Auth later means changing this function only.
 */
export async function getActor(): Promise<Actor> {
  if (!getConfig().AUTH_ENABLED) return { id: DEMO_USER_ID, kind: "demo", name: "Demo user" };
  // Authentication is not implemented yet: refuse rather than silently acting as the demo user.
  throw new AppError("UNAUTHENTICATED", "Authentication is enabled but no session provider is configured.");
}
