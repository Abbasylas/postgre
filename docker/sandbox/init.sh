#!/bin/sh
# Runs once, on first start of the sandbox cluster (docker-entrypoint-initdb.d), as the cluster superuser.
set -eu
: "${SANDBOX_REHEARSAL_PASSWORD:?SANDBOX_REHEARSAL_PASSWORD must be set}"
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v rehearsal_user="${SANDBOX_REHEARSAL_USER:-rehearsal}" \
  -v rehearsal_password="$SANDBOX_REHEARSAL_PASSWORD" \
  -f /docker/init-sandbox.sql
