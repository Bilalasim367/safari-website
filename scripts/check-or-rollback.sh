#!/usr/bin/env bash
# Run on cPanel after a deploy. If the site does not come up healthy, puts the
# previous build (.next.bak-*) back and restarts.
#
#   bash scripts/check-or-rollback.sh [https://safari-perfumes.com]
#
# Only the build is rolled back. The database is never touched.
set -uo pipefail
cd "${APP_ROOT:-$(dirname "$0")/..}" || exit 1

URL="${1:-https://safari-perfumes.com}"
ATTEMPTS="${ATTEMPTS:-12}"
WAIT="${WAIT:-5}"

healthy() {
  local i
  for i in $(seq 1 "$ATTEMPTS"); do
    if curl -fsS -m 15 -A "safari-deploy-check" "$URL/api/health" 2>/dev/null | grep -q '"status":"ok"' &&
       curl -fsS -m 15 -A "safari-deploy-check" -o /dev/null "$URL/" 2>/dev/null; then
      return 0
    fi
    echo "    not ready yet ($i/$ATTEMPTS)"
    sleep "$WAIT"
  done
  return 1
}

restart() { mkdir -p tmp && touch tmp/restart.txt; }

echo "==> Checking $URL"
if healthy; then
  echo "==> Healthy. Nothing to roll back."
  exit 0
fi

PREVIOUS=$(ls -d .next.bak-* 2>/dev/null | sort | tail -1)
if [ -z "$PREVIOUS" ] || [ ! -f "$PREVIOUS/BUILD_ID" ]; then
  echo "ERROR: site is unhealthy and there is no usable .next.bak-* build." >&2
  exit 2
fi

echo "==> Unhealthy. Restoring $PREVIOUS"
FAILED=".next.failed-$(date +%Y%m%d-%H%M%S)"
[ -d .next ] && { mv .next "$FAILED" || exit 2; }
if ! mv "$PREVIOUS" .next; then
  [ -d "$FAILED" ] && mv "$FAILED" .next
  echo "ERROR: could not restore $PREVIOUS" >&2
  exit 2
fi
restart

if healthy; then
  echo "==> Rolled back. The failed build is kept in $FAILED"
  exit 1
fi
echo "ERROR: still unhealthy after the rollback. Check the Node.js app log." >&2
exit 2
