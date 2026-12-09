import type { Metadata } from 'next';
import { LiveDashboard } from './live-dashboard';

/** Isi halaman baru tampil setelah sesi dimuat di browser, jadi navigasi memang tidak instan. */
export const instant = false;

export const metadata: Metadata = { title: 'Peta live' };

/** Peta live semua kurir (W-02..W-04). */
export default function DashboardPage() {
  return <LiveDashboard />;
}
