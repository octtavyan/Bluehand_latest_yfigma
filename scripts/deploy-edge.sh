#!/usr/bin/env bash
# Stages the live edge server and deploys it only with --apply (dry-run by default).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SLUG="make-server-bbc0c500"
REF="uarntnjpoikeoigyatao"
SRC="$ROOT/src/app/supabase"

APPLY=0
[ "${1:-}" = "--apply" ] && APPLY=1

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

mkdir -p "$STAGE/supabase/functions/$SLUG"
cp "$SRC"/functions/server/*.tsx "$STAGE/supabase/functions/$SLUG/"
cp "$SRC/config.toml" "$STAGE/supabase/config.toml"
[ -f "$STAGE/supabase/functions/$SLUG/index.tsx" ] || { echo "index.tsx lipseste"; exit 1; }

echo "Staged (project ref: $REF, function: $SLUG):"
(cd "$STAGE" && find supabase -type f | sort)

if [ "$APPLY" -ne 1 ]; then
  echo "Dry-run: nimic nu a fost deployat. Foloseste --apply pentru deploy."
  exit 0
fi

SUPABASE_ACCESS_TOKEN="${SUPABASE_ACCESS_TOKEN:-${DEPLOY_ACCESS_TOKEN:-}}"; export SUPABASE_ACCESS_TOKEN
[ -n "$SUPABASE_ACCESS_TOKEN" ] || { echo "DEPLOY_ACCESS_TOKEN lipseste"; exit 1; }
if command -v supabase >/dev/null; then SB=(supabase); else SB=(pnpm dlx supabase@latest); fi
cd "$STAGE"
"${SB[@]}" functions deploy "$SLUG" --project-ref "$REF" --no-verify-jwt
