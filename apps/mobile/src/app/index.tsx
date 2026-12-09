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

/** Layar utama kurir: indikator tracking, GPS, internet, dan antrian (M-07). */
export default function HomeScreen() {
  const { state, signOut } = useAuth();
  const { status, refresh } = useTrackingStatus();
  const [startError, setStartError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const autoStarted = useRef(false);

  // Tracking otomatis aktif setelah login (M-03); izin yang dicabut mengarah kembali ke setup.
  useEffect(() => {
    if (!status || autoStarted.current) return;
    if (!hasRequiredPermissions(status.permissions)) {
      router.replace('/setup');
      return;
    }
    autoStarted.current = true;
    if (!status.tracking) {
      startTracking()
        .then(refresh)
        .catch((err: unknown) => setStartError(err instanceof Error ? err.message : 'Gagal memulai tracking'));
    }
    void flushQueue().then(refresh);
  }, [status, refresh]);

  async function onSignOut() {
    setSigningOut(true);
    await signOut();
  }

  const name = state.status === 'signedIn' ? state.user.name : '';

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.greeting}>Halo, {name}</Text>

        <View style={[styles.hero, styles[`hero_${overallTone(status)}`]]}>
          <Text style={styles.heroTitle}>{overallLabel(status)}</Text>
          {startError && <Text style={styles.heroSub}>{startError}</Text>}
        </View>

        {status && (
          <View style={styles.card}>
            <StatusRow label="Tracking" value={status.tracking ? 'Aktif' : 'Tidak aktif'} tone={status.tracking ? 'ok' : 'bad'} />
            <StatusRow label="GPS" value={status.gpsEnabled ? 'Menyala' : 'Mati'} tone={status.gpsEnabled ? 'ok' : 'bad'} />
            <StatusRow
              label="Internet"
              value={status.online ? 'Terhubung' : 'Tidak ada internet'}
              tone={status.online ? 'ok' : 'warn'}
            />
            <StatusRow label="Lokasi terakhir" value={timeAgo(status.lastFixAt)} />
            <StatusRow label="Terkirim terakhir" value={timeAgo(status.lastSentAt)} />
            <StatusRow
              label="Antrian offline"
              value={`${status.queued} titik`}
              tone={status.queued > 100 ? 'warn' : undefined}
            />
          </View>
        )}

        {status && !isFullySetUp(status.permissions) && (
          <View style={styles.warning}>
            <Text style={styles.warningText}>
              Beberapa pengaturan yang disarankan belum aktif, sehingga tracking bisa terhenti saat HP tidak dipakai.
            </Text>
            <Button title="Periksa pengaturan" variant="outline" onPress={() => router.push('/setup')} />
          </View>
        )}

        <View style={{ height: 24 }} />
        <Text style={styles.hint}>Logout akan menghentikan pelacakan lokasi.</Text>
        <Button title="Logout" variant="outline" onPress={() => void onSignOut()} loading={signingOut} />
      </ScrollView>
    </SafeAreaView>
  );
}

function overallTone(s: TrackingStatus | null): Tone {
  if (!s) return 'warn';
  if (!s.tracking || !s.gpsEnabled) return 'bad';
  if (!s.online || s.lastError === 'auth') return 'warn';
  return 'ok';
}

function overallLabel(s: TrackingStatus | null): string {
  if (!s) return 'Memeriksa status…';
  if (!s.tracking) return 'Tracking tidak aktif';
  if (!s.gpsEnabled) return 'GPS mati — nyalakan lokasi HP';
  if (s.lastError === 'auth') return 'Sesi bermasalah — coba logout lalu login lagi';
  if (!s.online) return 'Tidak ada internet — lokasi disimpan di HP';
  return 'Tracking aktif';
}

function timeAgo(ms: number | null): string {
  if (!ms) return '—';
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `${s} detik lalu`;
  if (s < 3600) return `${Math.floor(s / 60)} menit lalu`;
  return `${Math.floor(s / 3600)} jam lalu`;
}

const toneColor: Record<Tone, string> = { ok: colors.success, warn: '#B45309', bad: colors.danger };

function StatusRow({ label, value, tone }: { label: string; value: string; tone?: Tone }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, tone && { color: toneColor[tone] }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flexGrow: 1, padding: 24, gap: 16 },
  greeting: { fontSize: 22, fontWeight: '700', color: colors.text },
  hero: { borderRadius: 12, padding: 16 },
  hero_ok: { backgroundColor: colors.successBg },
  hero_warn: { backgroundColor: '#FEF3C7' },
  hero_bad: { backgroundColor: colors.dangerBg },
  heroTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  heroSub: { fontSize: 14, color: colors.text, marginTop: 4 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 },
  rowLabel: { fontSize: 15, color: colors.muted },
  rowValue: { fontSize: 15, color: colors.text, fontWeight: '500' },
  warning: { backgroundColor: '#FEF3C7', borderRadius: 12, padding: 16, gap: 12 },
  warningText: { fontSize: 14, color: colors.text, lineHeight: 20 },
  hint: { fontSize: 13, color: colors.muted, textAlign: 'center' },
});
