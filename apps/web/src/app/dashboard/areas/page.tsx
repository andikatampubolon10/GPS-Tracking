import type { Metadata } from 'next';
import { AreasView } from './areas-view';

/** Isi halaman baru tampil setelah sesi dimuat di browser, jadi navigasi memang tidak instan. */
export const instant = false;

export const metadata: Metadata = { title: 'Area' };

/** Gambar dan kelola area poligon, serta riwayat masuk/keluar kurir (Fase 2). */
export default function AreasPage() {
  return <AreasView />;
}
