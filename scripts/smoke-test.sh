#!/usr/bin/env bash
# "Show me it works": a full exchange through the CamDX gateway mock.
# Needs the mocks running in the mocks-only setup:  npm run dev:mocks
# Usage: bash scripts/smoke-test.sh [--reset]
#   --reset  reload the placeholder data and clear the exchange log first.
#            Not the default: it would wipe organizer data loaded with npm run import.
set -u
cd "$(dirname "$0")/.."

env_get() { # value from .env, else the default
  local value=""
  [ -f .env ] && value=$(grep -E "^$1=" .env | tail -n 1 | cut -d= -f2- | tr -d '\r')
  echo "${value:-$2}"
}
GATEWAY_URL=$(env_get GATEWAY_URL http://localhost:4000)
GDI_HUB_URL=$(env_get GDI_HUB_URL http://localhost:4100)
GDI="$GATEWAY_URL/r1/CAMBODIA/GOV/MOI/GDI"
CLIENT="CAMBODIA/GOV/MOI/RESIDENCE-TRANSFER"
REQUEST_ID="MV-0001"
SOPHEA="010682723"
TODAY=$(date +%F)

pretty() {
  if command -v jq >/dev/null 2>&1; then jq .
  else node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{console.log(JSON.stringify(JSON.parse(s),null,2))}catch{console.log(s)}})"
  fi
}

PASS=0
FAIL=0
step() { printf '\n\033[1;36m== %s ==\033[0m\n' "$1"; }

# call <expected HTTP status> <curl arguments...>: prints the body, checks the status.
call() {
  local expected="$1"; shift
  local out status
  if ! out=$(curl -s -w '\n%{http_code}' "$@"); then
    printf '  \033[31m✘ no answer (is the server running? npm run dev:mocks)\033[0m\n'
    FAIL=$((FAIL + 1)); BODY=""; return
  fi
  status="${out##*$'\n'}"
  BODY="${out%$'\n'*}"
  echo "$BODY" | pretty
  if [ "$status" = "$expected" ]; then
    printf '  \033[32m✔ HTTP %s\033[0m\n' "$status"; PASS=$((PASS + 1))
  else
    printf '  \033[31m✘ HTTP %s (expected %s)\033[0m\n' "$status" "$expected"; FAIL=$((FAIL + 1))
  fi
}

# Through the gateway as the residence transfer service.
gateway() {
  local expected="$1"; shift
  call "$expected" -H "X-Road-Client: $CLIENT" -H "X-Request-Id: $REQUEST_ID" -H 'Content-Type: application/json' "$@"
}

step "1. Health of both mocks"
call 200 "$GATEWAY_URL/health"
if echo "$BODY" | grep -q '"consentCheck":"on"'; then
  printf '\n\033[33mThe gateway has the consent check on (full stack running).\nThis smoke test is for the mocks-only setup: stop it and run  npm run dev:mocks\033[0m\n'
  exit 1
fi
call 200 "$GDI_HUB_URL/health"

if [ "${1:-}" = "--reset" ]; then
  step "0. Reset: placeholder data, empty exchange log"
  call 200 -X POST "$GDI_HUB_URL/admin/reset"
  call 200 -X POST "$GATEWAY_URL/admin/reset"
fi

step "2. Get Sophea through the gateway (X-Request-Id: $REQUEST_ID)"
gateway 200 "$GDI/persons/$SOPHEA"

step "3. Verify Sophea with a typo: firstNameEn SOPHIA"
gateway 200 -X POST "$GDI/persons/verify" -d "{\"idNumber\":\"$SOPHEA\",\"firstNameEn\":\"SOPHIA\",\"lastNameEn\":\"CHAN\",\"dob\":\"1999-06-15\"}"

step "4. Her household"
gateway 200 "$GDI/persons/$SOPHEA/household"

step "5. Move-out from the Prey Veng household"
gateway 200 -X POST "$GDI/residence/move-out" \
  -d "{\"requestId\":\"$REQUEST_ID-OUT\",\"idNumber\":\"$SOPHEA\",\"fromHouseholdId\":\"HH-000001\",\"date\":\"$TODAY\"}"

step "6. Move-in to a Phnom Penh village (Phum 2, Phsar Depou Ti Muoy)"
gateway 200 -X POST "$GDI/residence/move-in" \
  -d "{\"requestId\":\"$REQUEST_ID-IN\",\"idNumber\":\"$SOPHEA\",\"villageCode\":\"12040102\",\"houseNo\":\"88\",\"street\":\"St. 289\",\"tenure\":\"RENTER\",\"date\":\"$TODAY\"}"

step "7. Move-in again with a new requestId: double registration blocked"
gateway 409 -X POST "$GDI/residence/move-in" \
  -d "{\"requestId\":\"MV-0002-IN\",\"idNumber\":\"$SOPHEA\",\"villageCode\":\"12010102\",\"tenure\":\"RENTER\",\"date\":\"$TODAY\"}"

step "8. Call GDI with an unknown client: denied (421, HTTP 403)"
call 403 -H "X-Road-Client: CAMBODIA/GOV/XYZ/UNKNOWN" -H "X-Request-Id: $REQUEST_ID" "$GDI/persons/$SOPHEA"

step "9. Exchange log for $REQUEST_ID (newest first), denied call included"
LOG=$(curl -s "$GATEWAY_URL/log?requestId=$REQUEST_ID&limit=20")
echo "$LOG" | node -e "
let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{
  const rows=JSON.parse(s).data;
  for (const r of rows) console.log([String(r.id).padStart(3), r.timestamp.slice(11,19), r.result.padEnd(7), String(r.errorCode).padEnd(4),
    (r.consent??'-').padEnd(7), r.method.padEnd(4), (r.provider??'-').padEnd(7), r.path, '←', r.client].join('  '));
})"
if echo "$LOG" | grep -q '"result":"DENIED"'; then
  printf '  \033[32m✔ denied call is in the log\033[0m\n'; PASS=$((PASS + 1))
else
  printf '  \033[31m✘ no denied call in the log\033[0m\n'; FAIL=$((FAIL + 1))
fi

printf '\n\033[1m%s checks passed, %s failed\033[0m\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
