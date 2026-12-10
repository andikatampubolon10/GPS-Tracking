#!/usr/bin/env bash
# Uji beban N HP (PRD Fase 3). Jalankan dari mana saja: bash loadtest/run.sh
#   DURATION=30m   lama skenario kirim rutin (default 30m)
#   DEVICES=50     jumlah HP simulasi (default 50)
#   KEEP=1         jangan hapus database uji sebelumnya
# Hasil: loadtest/results/n<DEVICES>/summary.md (+ file mentah di folder yang sama).
set -euo pipefail
cd "$(dirname "$0")"
DURATION=${DURATION:-30m}
export DEVICES=${DEVICES:-50}
export RUN=n$DEVICES
OUT=results/$RUN
SERVER=(postgres redis api caddy)

psql() { docker compose exec -T postgres psql -U gps -d gps -Atc "$1"; }
phase() { echo "$1,$(date +%s)" >> "$OUT/phases.csv"; }

if [ "${KEEP:-0}" != 1 ]; then docker compose down -v --remove-orphans >/dev/null 2>&1 || true; fi
rm -rf "$OUT" && mkdir -p "$OUT"

echo "==> Build dan start stack (2 CPU: ${SERVER_CPUS:-0,1})"
docker compose up -d --build --wait "${SERVER[@]}"
node scripts/prepare.mjs

echo "==> Sampling docker stats tiap ±3 detik"
ids=$(docker compose ps -q "${SERVER[@]}")
(
  while [ ! -f $OUT/stats.stop ]; do
    now=$(date +%s)
    docker stats --no-stream --format '{{.Name}},{{.CPUPerc}},{{.MemUsage}}' $ids | sed "s/^/$now,/" >> $OUT/stats.csv
    sleep 2
  done
) &
sampler=$!

sleep 20
phase idle_end

echo "==> Skenario lonjakan: $DEVICES HP x 100 titik sekaligus"
phase spike_start
docker compose --profile k6 run --rm -e MODE=spike -e DEVICES -e RUN k6 run --quiet ingest.js || true
phase spike_end
sleep 30

echo "==> Skenario rutin: $DEVICES HP selama $DURATION + 3 dashboard admin"
node scripts/latency.mjs 3 > $OUT/latency.log 2>&1 &
latency=$!
psql "select count(*) from locations" > $OUT/rows-before-steady.txt
phase steady_start
docker compose --profile k6 run --rm -e MODE=steady -e DURATION="$DURATION" -e DEVICES -e RUN k6 run --quiet ingest.js || true
phase steady_end
touch $OUT/latency.stop $OUT/stats.stop
wait "$latency" "$sampler" || true

echo "==> Ukuran database"
{
  echo "rows_total,$(psql "select count(*) from locations")"
  echo "rows_steady,$(( $(psql "select count(*) from locations") - $(cat $OUT/rows-before-steady.txt) ))"
  echo "bytes_raw,$(psql "select hypertable_size('locations')")"
  echo "geofence_events,$(psql "select count(*) from geofence_events")"
  psql "select compress_chunk(c, if_not_compressed => true) from show_chunks('locations') c" >/dev/null
  echo "bytes_compressed,$(psql "select hypertable_size('locations')")"
} > $OUT/db.csv

node scripts/report.mjs
echo "==> Selesai: loadtest/$OUT/summary.md"
