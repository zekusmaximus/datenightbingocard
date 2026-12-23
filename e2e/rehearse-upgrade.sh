#!/usr/bin/env bash
# Rehearses the production upgrade on the local Supabase stack:
#   1. database reset to the 2026 schema only
#   2. seeded with a lived-in 2026 card (e2e/seed-2026.mjs)
#   3. the 2027 migration applied on top, in one transaction
# Usage: e2e/rehearse-upgrade.sh [--stop-before-migration]
#
# The local stack must be running. Everything in the LOCAL database is replaced.
#   SUPABASE_BIN      the Supabase CLI (default: supabase)
#   SUPABASE_PROJECT  the project_id the stack was started with (default: the one in supabase/config.toml)
#   DB_URL            the local database, for the migration step
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SUPABASE="${SUPABASE_BIN:-supabase}"
DB_URL="${DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"

# The CLI resets to whatever migrations it finds in its working directory. It is given a
# throw-away one that holds the 2026 migration alone, so the real folder is never touched.
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/supabase/migrations"
cp "$ROOT/supabase/config.toml" "$STAGE/supabase/config.toml"
if [[ -n "${SUPABASE_PROJECT:-}" ]]; then
  sed -i.bak "s/^project_id = .*/project_id = \"$SUPABASE_PROJECT\"/" "$STAGE/supabase/config.toml"
fi
cp "$ROOT"/supabase/migrations/20251223060938_*.sql "$STAGE/supabase/migrations/"
"$SUPABASE" db reset --local --workdir "$STAGE" >"$STAGE/reset.log" 2>&1 || { cat "$STAGE/reset.log" >&2; exit 1; }
echo "reset to 2026 schema"

(cd "$ROOT" && node e2e/seed-2026.mjs)

if [[ "${1:-}" == "--stop-before-migration" ]]; then
  echo "stopped before the 2027 migration"
  exit 0
fi

for f in "$ROOT"/supabase/migrations/*.sql; do
  case "$f" in *20251223060938_*) continue ;; esac
  psql "$DB_URL" -v ON_ERROR_STOP=1 -q -1 -f "$f"
  echo "applied $(basename "$f")"
done
psql "$DB_URL" -q -c "notify pgrst, 'reload schema';"
