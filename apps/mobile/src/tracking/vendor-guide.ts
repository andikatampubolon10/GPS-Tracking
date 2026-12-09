import * as Device from 'expo-device';

/**
 * Panduan per merek HP agar aplikasi tidak dimatikan sistem di background.
 * Nama menu berbeda antar versi; teks ini perlu divalidasi saat uji di HP kurir (fase 4).
 */
const GUIDES: { match: RegExp; brand: string; steps: string[] }[] = [
  {
    match: /xiaomi|redmi|poco/i,
    brand: 'Xiaomi / Redmi / POCO',
    steps: [
      'Info aplikasi → Autostart: aktifkan.',
      'Info aplikasi → Penghemat baterai: pilih "Tanpa batasan".',
      'Buka aplikasi terbaru, tahan kartu GPS Kurir, lalu ketuk ikon gembok.',
    ],
  },
  {
    match: /oppo|realme|oneplus/i,
    brand: 'OPPO / realme / OnePlus',
    steps: [
      'Info aplikasi → Penggunaan baterai: aktifkan "Izinkan aktivitas latar belakang" dan "Izinkan mulai otomatis".',
      'Buka aplikasi terbaru, tahan kartu GPS Kurir, lalu pilih "Kunci".',
    ],
  },
  {
    match: /vivo|iqoo/i,
    brand: 'vivo / iQOO',
    steps: [
      'i Manager → Manajemen aplikasi → Autostart: aktifkan GPS Kurir.',
      'Pengaturan → Baterai → Konsumsi daya latar belakang tinggi: izinkan GPS Kurir.',
    ],
  },
  {
    match: /samsung/i,
    brand: 'Samsung',
    steps: [
      'Info aplikasi → Baterai: pilih "Tidak dibatasi".',
      'Pengaturan → Perawatan perangkat → Baterai → Batas penggunaan latar belakang: pastikan GPS Kurir tidak ada di "Aplikasi tidur".',
    ],
  },
  {
    match: /huawei|honor/i,
    brand: 'Huawei / Honor',
    steps: [
      'Pengaturan → Baterai → Peluncuran aplikasi: matikan "Kelola otomatis" untuk GPS Kurir, lalu aktifkan semua opsi.',
    ],
  },
];

export function vendorGuide(): { brand: string; steps: string[] } | null {
  const name = `${Device.manufacturer ?? ''} ${Device.brand ?? ''}`;
  const guide = GUIDES.find((g) => g.match.test(name));
  return guide ? { brand: guide.brand, steps: guide.steps } : null;
}
