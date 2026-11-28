#!/usr/bin/env bash
# Black-box system tests: drive a RUNNING API over HTTP with curl + jq.
# These are the repo-home equivalent of the journey scripts used to verify
# Part 6 / Sprint 3 / registry. They assume a fresh, seeded tracparc_test DB
# and a dev-auth server (TRACPARC_DEV_AUTH=true, TRACPARC_RATE_LIMIT_DISABLE=true).
set -uo pipefail

BASE="${BASE_URL:-http://localhost:8080}"
ADMIN_H=(-H 'X-User-Id: 1' -H 'X-Sacco-Id: 1' -H 'X-Role: parcel_ops_manager')
SENDER_H=(-H 'X-User-Id: 3' -H 'X-Sacco-Id: 1' -H 'X-Role: sender')
CREW_H=(-H 'X-User-Id: 2' -H 'X-Sacco-Id: 1' -H 'X-Role: vehicle_crew')

PASS=0; FAIL=0
check() {
  local name="$1" got="$2" want="$3"
  if [ "$got" = "$want" ]; then
    printf 'PASS %-48s (%s)\n' "$name" "$got"; PASS=$((PASS+1))
  else
    printf 'FAIL %-48s got=%s want=%s\n' "$name" "$got" "$want"; FAIL=$((FAIL+1))
  fi
}
# call METHOD PATH [curl args...] -> sets CODE, BODY
call() {
  local method="$1" path="$2"; shift 2
  local out
  out=$(curl -s -o /tmp/sys-body -w '%{http_code}' -X "$method" "$BASE$path" "$@")
  CODE="$out"; BODY=$(cat /tmp/sys-body)
}
jget() { printf '%s' "$BODY" | jq -r "$1" 2>/dev/null; }

echo "=== system suite against $BASE ==="

# --- health ---
call GET /healthz
check "health 200" "$CODE" "200"

# --- public track unknown ---
call GET /v1/track/TP-DOESNOTEXIST
check "unknown public track 404" "$CODE" "404"

# --- register a parcel (ops) ---
call POST /v1/parcels "${ADMIN_H[@]}" -H 'Content-Type: application/json' \
  -d '{"route_id":1,"sender_name":"Grace Wanjiru","sender_phone":"+254700000004","recipient_name":"R","recipient_phone":"+254700000099"}'
check "register 201" "$CODE" "201"
PCODE=$(jget '.code')
PID=$(jget '.id')

# --- staff read has numeric id ---
call GET "/v1/parcels/$PCODE" "${ADMIN_H[@]}"
check "get parcel 200" "$CODE" "200"
check "staff view has id" "$(jget 'has("id")')" "true"

# --- public track stripped ---
call GET "/v1/track/$PCODE"
check "public track 200" "$CODE" "200"
check "no actor_name leak" "$(printf '%s' "$BODY" | grep -c actor_name)" "0"

# --- custody event + idempotency (ops may record price_confirmed; valid UUID) ---
EVUUID=$(cat /proc/sys/kernel/random/uuid)
EVENT_JSON="{\"events\":[{\"event_uuid\":\"$EVUUID\",\"parcel_id\":$PID,\"event_type\":\"price_confirmed\",\"captured_at\":\"2026-11-18T09:00:00Z\",\"payload\":\"{\\\"size_class\\\":\\\"small\\\",\\\"charge\\\":450}\"}]}"
call POST /v1/events "${ADMIN_H[@]}" -H 'Content-Type: application/json' -d "$EVENT_JSON"
check "event 200" "$CODE" "200"
check "event accepted" "$(jget '.results[0].accepted')" "true"
call POST /v1/events "${ADMIN_H[@]}" -H 'Content-Type: application/json' -d "$EVENT_JSON"
check "replay duplicate flag" "$(jget '.results[0].duplicate')" "true"

# --- role gates ---
call POST /v1/positions "${SENDER_H[@]}" -H 'Content-Type: application/json' \
  -d '{"positions":[{"vehicle_id":1,"lat":-1.29,"lon":36.82,"recorded_at":"2026-11-18T10:00:00Z"}]}'
check "sender positions 403" "$CODE" "403"
call POST /v1/positions "${CREW_H[@]}" -H 'Content-Type: application/json' \
  -d '{"positions":[{"vehicle_id":1,"lat":-1.29,"lon":36.82,"recorded_at":"2026-11-18T10:00:01Z"}]}'
check "crew positions 200" "$CODE" "200"

# --- auth gate ---
call GET /v1/my/parcels
check "no-auth 401" "$CODE" "401"

# --- registry read aliases ---
for d in routes vehicles depots staff; do
  call GET "/v1/$d" "${ADMIN_H[@]}"
  check "registry /$d 200" "$CODE" "200"
done

# --- analytics roles ---
call GET /v1/analytics "${ADMIN_H[@]}"
check "analytics ops 200" "$CODE" "200"
call GET /v1/crm/tiers "${SENDER_H[@]}"
check "crm sender 403" "$CODE" "403"

echo "=== RESULT PASS=$PASS FAIL=$FAIL ==="
[ "$FAIL" -eq 0 ]
