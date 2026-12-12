#!/usr/bin/env bash
# Run once inside WSL as root:  wsl -d Ubuntu-22.04 -u root -- bash scripts/setup-local-db.sh
set -e
service postgresql start
su postgres -c "psql -tc \"SELECT 1 FROM pg_roles WHERE rolname='anantkaal'\"" | grep -q 1 || \
  su postgres -c "psql -c \"CREATE USER anantkaal WITH PASSWORD 'anantkaal_dev' CREATEDB;\""
su postgres -c "psql -tc \"SELECT 1 FROM pg_database WHERE datname='manufacturing'\"" | grep -q 1 || \
  su postgres -c "createdb -O anantkaal manufacturing"
echo "Local database ready: postgres://anantkaal:anantkaal_dev@localhost:5432/manufacturing"
