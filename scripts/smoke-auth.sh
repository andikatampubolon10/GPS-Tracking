#!/usr/bin/env bash
# Smoke test alur auth terhadap API yang sedang berjalan (setelah db:migrate dan db:seed).
# Pakai: API_URL=http://localhost:3000 bash scripts/smoke-auth.sh
set -euo pipefail

API_URL="${API_URL:-http://localhost:3000}"
ADMIN_EMAIL="${SEED_ADMIN_EMAIL:-admin@example.com}"
ADMIN_PASSWORD="${SEED_ADMIN_PASSWORD:-admin12345}"
COURIER_EMAIL="${SEED_COURIER_EMAIL:-kurir@example.com}"
COURIER_PASSWORD="${SEED_COURIER_PASSWORD:-kurir12345}"

BODY="$(mktemp)"
trap 'rm -f "$BODY"' EXIT

fail() { echo "GAGAL: $*" >&2; exit 1; }

# post <path> <json> [token] -> mencetak status HTTP; body disimpan di $BODY
post() {
  local auth=()
  [[ -n "${3:-}" ]] && auth=(-H "authorization: Bearer $3")
  curl -s -o "$BODY" -w '%{http_code}' -X POST "$API_URL$1" \
    -H 'content-type: application/json' "${auth[@]}" -d "$2" || true
}
get() {
  curl -s -o "$BODY" -w '%{http_code}' "$API_URL$1" -H "authorization: Bearer $2" || true
}
json() { node -e "process.stdout.write(String(JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'))$1))" "$BODY"; }
expect() { [[ "$1" == "$2" ]] || fail "$3: status $1 (harusnya $2): $(cat "$BODY")"; echo "ok  $3"; }

status=$(curl -s -o "$BODY" -w '%{http_code}' "$API_URL/health" || true)
expect "$status" 200 "health"

expect "$(post /auth/login "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"salah\",\"client\":\"web\"}")" 401 "password salah ditolak"

expect "$(post /auth/login "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\",\"client\":\"web\"}")" 200 "login admin (web)"
admin_access=$(json .accessToken)
admin_refresh=$(json .refreshToken)

expect "$(post /auth/login "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\",\"client\":\"mobile\",\"device\":{\"installationId\":\"smoke-admin-device\"}}")" 403 "admin ditolak di mobile"
expect "$(post /auth/login "{\"email\":\"$COURIER_EMAIL\",\"password\":\"$COURIER_PASSWORD\",\"client\":\"web\"}")" 403 "kurir ditolak di dashboard (W-01)"

device='{"installationId":"smoke-test-device-1","model":"CI","androidVersion":"15","appVersion":"0.1.0"}'
expect "$(post /auth/login "{\"email\":\"$COURIER_EMAIL\",\"password\":\"$COURIER_PASSWORD\",\"client\":\"mobile\",\"device\":$device}")" 200 "login kurir (mobile)"
courier_access=$(json .accessToken)
courier_refresh=$(json .refreshToken)

expect "$(get /auth/me "$courier_access")" 200 "me kurir"
policy=$(node -p "require('./packages/shared/dist').PRIVACY_POLICY_VERSION")
expect "$(post /auth/consent "{\"policyVersion\":\"$policy\"}" "$courier_access")" 200 "persetujuan kurir dicatat"
expect "$(post /auth/consent "{\"policyVersion\":\"$policy\"}" "$admin_access")" 403 "admin tidak bisa memberi consent kurir"

# --- Ingest lokasi (fase 2) ---
batch=$(node -e '
  const now = Date.now();
  const p = (s, o = {}) => ({ lat: -6.2 + s * 1e-5, lng: 106.8, accuracy: 8, speed: 4, heading: 90, battery: 77,
    recordedAt: new Date(now - (30 - s) * 1000).toISOString(), ...o });
  process.stdout.write(JSON.stringify({ points: [p(0), p(5), p(10), p(15, { lat: -7.5 }), p(20, { accuracy: 900 })] }));
')
expect "$(post /locations/batch "$batch" "$courier_access")" 200 "ingest batch lokasi"
[[ "$(json .accepted)" == 3 ]] || fail "harusnya 3 titik diterima: $(cat "$BODY")"
[[ "$(json .rejected.length)" == 2 ]] || fail "harusnya 2 titik ditolak: $(cat "$BODY")"
expect "$(post /locations/batch "$batch" "$courier_access")" 200 "kirim ulang batch yang sama"
[[ "$(json .accepted)" == 0 && "$(json .duplicates)" == 3 ]] || fail "kirim ulang harus jadi duplikat: $(cat "$BODY")"
expect "$(post /locations/batch "$batch" "$admin_access")" 403 "admin tidak bisa mengirim lokasi"
expect "$(post /locations/batch '{"points":[]}' "$courier_access")" 400 "batch kosong ditolak"

expect "$(post /auth/refresh "{\"refreshToken\":\"$courier_refresh\"}")" 200 "refresh token dirotasi"
new_refresh=$(json .refreshToken)
expect "$(post /auth/refresh "{\"refreshToken\":\"$courier_refresh\"}")" 401 "refresh token lama tidak bisa dipakai lagi"

expect "$(post /auth/logout "{\"refreshToken\":\"$new_refresh\"}")" 204 "logout kurir"
expect "$(post /auth/refresh "{\"refreshToken\":\"$new_refresh\"}")" 401 "refresh setelah logout ditolak"
expect "$(post /auth/logout "{\"refreshToken\":\"$admin_refresh\"}")" 204 "logout admin"

echo "Semua smoke test auth lulus."
