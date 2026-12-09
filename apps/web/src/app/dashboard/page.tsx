import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Dashboard' };

/** Kerangka tata letak dashboard. Peta live dan panel kurir dibangun di fase 3. */
export default function DashboardPage() {
  return (
    <div className="grid flex-1 grid-cols-1 md:grid-cols-[320px_1fr]">
      <aside className="border-b p-4 md:border-r md:border-b-0">
        <h2 className="text-sm font-medium">Kurir</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Daftar kurir (online/offline, update terakhir, baterai) tampil di sini.
        </p>
      </aside>
      <section className="flex min-h-80 items-center justify-center bg-muted/40 p-4 text-sm text-muted-foreground">
        Peta live MapLibre tampil di sini.
      </section>
    </div>
  );
}
