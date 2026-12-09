import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, colors } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';
import { startTracking } from '@/tracking/control';
import { hasRequiredPermissions, isFullySetUp } from '@/tracking/permissions';
import { flushQueue } from '@/tracking/uploader';
import { type TrackingStatus, useTrackingStatus } from '@/tracking/use-tracking-status';

type Tone = 'ok' | 'warn' | 'bad';

interface CardState {
  tone: Tone;
  title: string;
  detail?: string;
  action?: { title: string; run: () => Promise<void> | void };
}

/**
 * Beranda kurir: satu kartu status yang berubah sesuai kondisi (M-07).
 * Kurir tidak perlu menekan apa pun; tombol hanya muncul bila ada yang harus dibetulkan.
 */
export default function HomeScreen() {
  const { state } = useAuth();
  const { status, refresh } = useTrackingStatus();
  const [startError, setStartError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const autoStarted = useRef(false);

  // Tracking otomatis aktif setelah login (M-03); izin yang dicabut mengarah kembali ke setup.
  useEffect(() => {
    if (!status || autoStarted.current) return;
    if (!hasRequiredPermissions(status.permissions)) {
      router.replace('/setup');
      return;
    }
    autoStarted.current = true;
    if (!status.tracking) void start();
    void flushQueue().then(refresh);
    // start() hanya dipanggil sekali di sini; dependensinya cukup status.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, refresh]);

  async function start() {
    setStartError(null);
    try {
      await startTracking();
    } catch (err) {
      setStartError(err instanceof Error ? err.message : 'Gagal memulai tracking');
    }
    await refresh();
  }

  async function runAction(run: () => Promise<void> | void) {
    setBusy(true);
    try {
      await run();
    } catch {
      // Dialog sistem ditolak kurir; kartu tetap menampilkan masalahnya.
    } finally {
      setBusy(false);
      void refresh();
    }
  }

  const name = state.status === 'signedIn' ? state.user.name : '';
  const card = cardState(status, startError, start);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.greeting}>Halo, {name}</Text>

        <View style={[styles.card, styles[`card_${card.tone}`]]}>
          <View style={styles.cardHead}>
            <View style={[styles.dot, { backgroundColor: toneColor[card.tone] }]} />
            <Text style={styles.cardTitle}>{card.title}</Text>
          </View>
          {card.detail && <Text style={styles.cardDetail}>{card.detail}</Text>}
          {card.action && (
            <View style={styles.cardAction}>
              <Button title={card.action.title} loading={busy} onPress={() => void runAction(card.action!.run)} />
            </View>
          )}
        </View>

        {status && hasRequiredPermissions(status.permissions) && !isFullySetUp(status.permissions) && (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>
              Beberapa pengaturan yang disarankan belum aktif, sehingga tracking bisa terhenti saat HP tidak dipakai.
            </Text>
            <Button title="Periksa pengaturan" variant="outline" onPress={() => router.push('/setup')} />
          </View>
        )}

        <Text style={styles.hint}>Lokasi dikirim otomatis selama Anda login. Anda tidak perlu menekan apa pun.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Urutan menentukan prioritas: masalah yang menghentikan tracking ditampilkan lebih dulu. */
function cardState(s: TrackingStatus | null, startError: string | null, retry: () => Promise<void>): CardState {
  if (!s) return { tone: 'warn', title: 'Memeriksa status…' };
  if (!hasRequiredPermissions(s.permissions)) {
    return {
      tone: 'bad',
      title: 'Izin lokasi dicabut',
      detail: 'Lokasi tidak bisa dikirim. Pilih "Izinkan sepanjang waktu" untuk aplikasi ini.',
      action: { title: 'Atur izin', run: () => router.push('/setup') },
    };
  }
  if (!s.gpsEnabled) {
    return {
      tone: 'bad',
      title: 'GPS mati',
      detail: 'Nyalakan lokasi HP agar posisi Anda terkirim.',
      action: { title: 'Nyalakan GPS', run: () => Location.enableNetworkProviderAsync() },
    };
  }
  if (!s.tracking) {
    return {
      tone: 'bad',
      title: 'Tracking tidak aktif',
      detail: startError ?? 'Pelacakan sedang dimulai…',
      action: startError ? { title: 'Coba lagi', run: retry } : undefined,
    };
  }
  if (s.lastError === 'auth') {
    return { tone: 'warn', title: 'Sesi bermasalah', detail: 'Buka Profil, logout, lalu login lagi.' };
  }
  if (!s.online) {
    return { tone: 'warn', title: 'Tidak ada internet', detail: 'Lokasi disimpan di HP dan dikirim saat internet kembali.' };
  }
  const last = s.lastSentAt ?? s.lastFixAt;
  return { tone: 'ok', title: 'Tracking aktif', detail: last ? `Terakhir ${clock(last)}` : 'Menunggu lokasi pertama…' };
}

function clock(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const toneColor: Record<Tone, string> = { ok: colors.success, warn: '#B45309', bad: colors.danger };

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flexGrow: 1, padding: 24, gap: 16 },
  greeting: { fontSize: 22, fontWeight: '700', color: colors.text },
  card: { borderRadius: 16, padding: 20, gap: 8 },
  card_ok: { backgroundColor: colors.successBg },
  card_warn: { backgroundColor: '#FEF3C7' },
  card_bad: { backgroundColor: colors.dangerBg },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 14, height: 14, borderRadius: 7 },
  cardTitle: { fontSize: 20, fontWeight: '700', color: colors.text, flexShrink: 1 },
  cardDetail: { fontSize: 15, color: colors.text, lineHeight: 21 },
  cardAction: { marginTop: 8 },
  notice: { backgroundColor: '#FEF3C7', borderRadius: 12, padding: 16, gap: 12 },
  noticeText: { fontSize: 14, color: colors.text, lineHeight: 20 },
  hint: { fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 'auto' },
});
