-- Better Auth two-factor (TOTP + backup codes) schema. Generated like 0002_auth.sql: Better Auth's schema planner
-- (getMigrations().compileMigrations() with the twoFactor plugin) against a throwaway database already at 0002, then committed
-- so only our migration runner applies it. Regenerate and diff when upgrading better-auth.
alter table "user" add column "twoFactorEnabled" boolean default false;

create table "twoFactor" ("id" uuid default pg_catalog.gen_random_uuid() not null primary key, "secret" text not null, "backupCodes" text not null, "userId" uuid not null references "user" ("id") on delete cascade, "verified" boolean, "failedVerificationCount" integer, "lockedUntil" timestamptz);

create index "twoFactor_secret_idx" on "twoFactor" ("secret");
create index "twoFactor_userId_idx" on "twoFactor" ("userId");
