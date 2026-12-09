import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgres://gps:gps_dev_password@localhost:5432/gps',
  },
  // Tabel milik ekstensi (PostGIS, TimescaleDB) tidak dikelola Drizzle.
  extensionsFilters: ['postgis'],
  schemaFilter: ['public'],
});
