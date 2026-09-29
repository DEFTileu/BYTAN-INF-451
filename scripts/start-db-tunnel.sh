#!/usr/bin/env bash
# Opens a local-only SSH tunnel to the BYTAN PostgreSQL container on production.
# The database is never exposed publicly; it is reachable at 127.0.0.1:5433.

set -euo pipefail

local_port="${BYTAN_DB_TUNNEL_PORT:-5433}"
server_host="${BYTAN_SERVER_HOST:?Set BYTAN_SERVER_HOST to the production server's host/IP.}"
server_user="${BYTAN_SERVER_USER:?Set BYTAN_SERVER_USER to the production SSH user.}"
ssh_key="${BYTAN_SSH_KEY:?Set BYTAN_SSH_KEY to the path of your production SSH key.}"

if [[ ! -r "$ssh_key" ]]; then
  echo "SSH key is not readable: $ssh_key" >&2
  exit 1
fi

if lsof -nP -iTCP:"$local_port" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "127.0.0.1:$local_port is already in use; the database tunnel may already be running."
  exit 0
fi

echo "Resolving the internal address of bytan_db..."
db_host="$(ssh \
  -o BatchMode=yes \
  -o ConnectTimeout=10 \
  -i "$ssh_key" \
  "$server_user@$server_host" \
  "docker inspect bytan_db --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}'"
)"

if [[ -z "$db_host" ]]; then
  echo "Could not determine the internal address of the bytan_db container." >&2
  exit 1
fi

echo "Tunnel active while this terminal stays open: postgresql://127.0.0.1:$local_port → bytan_db:5432"
exec ssh \
  -N \
  -o BatchMode=yes \
  -o ExitOnForwardFailure=yes \
  -o ServerAliveInterval=30 \
  -o ServerAliveCountMax=3 \
  -i "$ssh_key" \
  -L "127.0.0.1:$local_port:$db_host:5432" \
  "$server_user@$server_host"
