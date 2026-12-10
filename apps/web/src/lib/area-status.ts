import type { CourierAreaStatus } from '@gps/shared';

/** "Sudah sampai di Gudang Medan" / "Meninggalkan Gudang Medan" (A-08, A-09). */
export function areaStatusText(s: CourierAreaStatus): string {
  return s.type === 'enter' ? `Sudah sampai di ${s.areaName}` : `Meninggalkan ${s.areaName}`;
}

export function areaStatusClass(s: CourierAreaStatus): string {
  return s.type === 'enter' ? 'text-emerald-700' : 'text-amber-700';
}
