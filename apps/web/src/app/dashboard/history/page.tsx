import type { Metadata } from 'next';
import { Suspense } from 'react';
import { HistoryView } from './history-view';

/** Isi halaman baru tampil setelah sesi dimuat di browser, jadi navigasi memang tidak instan. */
export const instant = false;

export const metadata: Metadata = { title: 'Riwayat rute' };

export default function HistoryPage() {
  return (
    <Suspense fallback={<div className="p-4 text-sm text-muted-foreground">Memuat…</div>}>
      <HistoryView />
    </Suspense>
  );
}
