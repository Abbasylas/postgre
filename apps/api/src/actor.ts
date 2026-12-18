export const DEMO_USER_ID = "00000000-0000-4000-8000-000000000001";

export interface Actor {
  id: string;
  kind: "demo" | "user";
  name: string;
}

// Identity is resolved per request by AuthService.actorFor (src/auth/auth.service.ts): the demo actor when
// AUTH_ENABLED is false, otherwise the Better Auth session user. Every repository scopes by actor.id.
