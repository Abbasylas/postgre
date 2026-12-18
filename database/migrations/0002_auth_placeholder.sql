-- Placeholder only. Better Auth owns its own tables (user, session, account, verification) and generates its
-- migration with its CLI. That command is NOT run by this repository until the owner authorizes database setup
-- and a session provider is wired in apps/api/src/actor.ts. Until then every request uses the demo actor.
-- When enabled, projects.owner_id should reference the Better Auth user id.
SELECT 1;
