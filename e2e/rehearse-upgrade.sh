#!/usr/bin/env bash
# Rehearses the production upgrade on the local Supabase stack:
#   1. database reset to the 2026 schema only
#   2. seeded with a lived-in 2026 card (e2e/seed-2026.mjs)
#   3. the 2027 migration applied on top, in one transaction
# Usage: e2e/rehearse-upgrade.sh [--stop-before-migration]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORKDIR="${SUPABASE_WORKDIR:-/tmp/claude-0/s/254984404936/scratchpad/sblocal}"
SUPABASE="${SUPABASE_BIN:-/tmp/claude-0/s/254984404936/scratchpad/sbcli/node_modules/.bin/supabase}"
DB_URL="${DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"

rm -f "$WORKDIR"/supabase/migrations/*.sql
cp "$ROOT"/supabase/migrations/20251223060938_*.sql "$WORKDIR/supabase/migrations/"
"$SUPABASE" db reset --workdir "$WORKDIR" --yes >/dev/null 2>&1 || "$SUPABASE" db reset --workdir "$WORKDIR" >/dev/null 2>&1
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
