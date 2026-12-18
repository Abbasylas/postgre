-- Hardens the rehearsal sandbox cluster. Run once as the cluster superuser (docker/sandbox/init.sh does this on first
-- start), with psql variables:  -v rehearsal_user=rehearsal -v rehearsal_password=...
--
-- The worker connects ONLY as this role. User migration SQL therefore runs with: no superuser, no role/replication
-- rights, a small connection budget, bounded temp files, no parallel workers, and server-enforced timeouts that a
-- plain SET in the migration cannot raise above what the worker applies (and the SQL policy refuses SET anyway).

CREATE ROLE :"rehearsal_user" LOGIN PASSWORD :'rehearsal_password'
  CREATEDB NOSUPERUSER NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 8;

-- Defaults for every session of this role (SUSET settings such as temp_file_limit can only be set here, by a superuser).
ALTER ROLE :"rehearsal_user" SET temp_file_limit = '256MB';
ALTER ROLE :"rehearsal_user" SET statement_timeout = '60s';
ALTER ROLE :"rehearsal_user" SET lock_timeout = '5s';
ALTER ROLE :"rehearsal_user" SET idle_in_transaction_session_timeout = '30s';
ALTER ROLE :"rehearsal_user" SET idle_session_timeout = '120s';
ALTER ROLE :"rehearsal_user" SET work_mem = '16MB';
ALTER ROLE :"rehearsal_user" SET maintenance_work_mem = '64MB';
ALTER ROLE :"rehearsal_user" SET max_parallel_workers_per_gather = 0;
ALTER ROLE :"rehearsal_user" SET log_statement = 'none';

-- Nobody else may connect to the maintenance database or to templates; databases the worker creates are its own.
REVOKE ALL ON DATABASE postgres FROM PUBLIC;
GRANT CONNECT ON DATABASE postgres TO :"rehearsal_user";
REVOKE ALL ON DATABASE template1 FROM PUBLIC;
