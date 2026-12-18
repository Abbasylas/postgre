-- Optional demo rows for a *postgres-mode* installation. NOT EXECUTED by this repository.
-- Demo mode needs no seed: it builds its data in memory by running the real engine over the bundled fixtures.
-- The owner id below is the fixed demo actor used while AUTH_ENABLED=false.
INSERT INTO projects (id, owner_id, name, description, pg_version, environment)
VALUES ('11111111-1111-4111-8111-111111111111', '00000000-0000-4000-8000-000000000001', 'Storefront (sample)', 'Sample project. Add the baseline schema and migrations through the app.', 16, 'staging')
ON CONFLICT DO NOTHING;
