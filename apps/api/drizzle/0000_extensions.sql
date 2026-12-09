-- Ekstensi yang dibutuhkan sebelum tabel dibuat.
CREATE EXTENSION IF NOT EXISTS timescaledb;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS postgis;--> statement-breakpoint
-- gen_random_uuid() sudah bawaan PostgreSQL 13+, pgcrypto tidak diperlukan.
SELECT 1;
