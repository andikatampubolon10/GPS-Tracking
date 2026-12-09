-- Riwayat lokasi sebagai hypertable TimescaleDB: satu chunk per hari.
SELECT create_hypertable('locations', by_range('recorded_at', INTERVAL '1 day'), migrate_data => true);--> statement-breakpoint

-- Kompresi chunk yang lebih tua dari 7 hari (PRD: tabel locations).
-- Data dikelompokkan per kurir agar query riwayat per kurir tetap cepat.
ALTER TABLE locations SET (
  timescaledb.compress,
  timescaledb.compress_segmentby = 'user_id, device_id',
  timescaledb.compress_orderby = 'recorded_at DESC'
);--> statement-breakpoint
SELECT add_compression_policy('locations', INTERVAL '7 days');--> statement-breakpoint

-- Retensi (B-05, P1) belum diputuskan. Setelah ada keputusan, jalankan misalnya:
--   SELECT add_retention_policy('locations', INTERVAL '180 days');
SELECT 1;
