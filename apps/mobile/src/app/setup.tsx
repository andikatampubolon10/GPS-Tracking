import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, colors, ErrorText } from '@/components/ui';
import { startTracking } from '@/tracking/control';
import {
  hasRequiredPermissions,
  openAppSettings,
  type PermissionState,
  readPermissions,
  requestBackgroundLocation,
  requestBatteryUnrestricted,
  requestForegroundLocation,
  requestNotifications,
} from '@/tracking/permissions';
import { vendorGuide } from '@/tracking/vendor-guide';

interface Step {
  key: keyof PermissionState;
  title: string;
  why: string;
  action: string;
  required: boolean;
  request: () => Promise<void>;
}

/** Urutan penting: izin "sepanjang waktu" hanya bisa diminta setelah izin lokasi biasa diberikan. */
const STEPS: Step[] = [
  {
    key: 'foregroundLocation',
    title: '1. Izin lokasi',
    why: 'Agar aplikasi bisa membaca posisi GPS HP Anda.',
    action: 'Izinkan lokasi',
    required: true,
    request: requestForegroundLocation,
  },
  {
    key: 'backgroundLocation',
    title: '2. Lokasi sepanjang waktu',
    why: 'Agar lokasi tetap terkirim saat aplikasi ditutup atau layar mati. Di halaman yang terbuka, pilih "Izinkan sepanjang waktu".',
    action: 'Buka pengaturan lokasi',
    required: true,
    request: requestBackgroundLocation,
  },
  {
    key: 'notifications',
    title: '3. Notifikasi',
    why: 'Notifikasi "Tracking aktif" menandakan pelacakan sedang berjalan.',
    action: 'Izinkan notifikasi',
    required: false,
    request: requestNotifications,
  },
  {
    key: 'batteryUnrestricted',
    title: '4. Optimasi baterai',
    why: 'Tanpa pengecualian ini, sistem dapat menghentikan pelacakan saat HP tidak dipakai.',
    action: 'Matikan optimasi baterai',
    required: false,
    request: requestBatteryUnrestricted,
  },
];

/** Alur izin dengan layar penjelasan (M-02). */
export default function SetupScreen() {
  const [perms, setPerms] = useState<PermissionState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const guide = vendorGuide();

  const refresh = useCallback(async () => setPerms(await readPermissions()), []);

  useEffect(() => {
    void refresh();
    // Kurir kembali dari halaman pengaturan sistem.
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void refresh());
    return () => sub.remove();
  }, [refresh]);

  async function run(step: Step) {
    setError(null);
    try {
      await step.request();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuka pengaturan');
    }
    await refresh();
  }

  async function onContinue() {
    setStarting(true);
    setError(null);
    try {
      await startTracking();
      router.replace('/(tabs)/index');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memulai tracking');
      setStarting(false);
    }
  }

  const ready = perms !== null && hasRequiredPermissions(perms);
  const nextIndex = perms ? STEPS.findIndex((s) => !perms[s.key]) : -1;

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>Siapkan pelacakan</Text>
        <Text style={styles.subtitle}>Lakukan langkah berikut agar lokasi terkirim terus selama 24 jam.</Text>

        {STEPS.map((step, i) => {
          const done = perms?.[step.key] === true;
          // Lokasi sepanjang waktu baru bisa diminta setelah izin lokasi biasa.
          const blocked = step.key === 'backgroundLocation' && !perms?.foregroundLocation;
          return (
            <View key={step.key} style={styles.step}>
              <View style={styles.stepHeader}>
                <Text style={styles.stepTitle}>{step.title}</Text>
                <Text style={[styles.badge, done ? styles.badgeDone : step.required ? styles.badgeTodo : styles.badgeOptional]}>
                  {done ? 'Selesai' : step.required ? 'Wajib' : 'Disarankan'}
                </Text>
              </View>
              <Text style={styles.why}>{step.why}</Text>
              {!done && !blocked && (
                <Button
                  title={step.action}
                  variant={i === nextIndex ? 'primary' : 'outline'}
                  onPress={() => void run(step)}
                />
              )}
            </View>
          );
        })}

        {guide && (
          <View style={styles.step}>
            <Text style={styles.stepTitle}>5. Pengaturan khusus {guide.brand}</Text>
            {guide.steps.map((s) => (
              <Text key={s} style={styles.why}>
                • {s}
              </Text>
            ))}
            <Button title="Buka info aplikasi" variant="outline" onPress={() => void openAppSettings()} />
          </View>
        )}

        <ErrorText>{error}</ErrorText>
        <Button title={ready ? 'Mulai tracking' : 'Lengkapi izin wajib dulu'} onPress={onContinue} loading={starting} disabled={!ready} />
        {!ready && <Text style={styles.hint}>Tombol aktif setelah langkah 1 dan 2 selesai.</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, gap: 16 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: 15, color: colors.muted, marginTop: -8 },
  step: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 16,
    gap: 10,
  },
  stepHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stepTitle: { fontSize: 16, fontWeight: '600', color: colors.text },
  why: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  badge: { fontSize: 12, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
  badgeDone: { color: colors.success, backgroundColor: colors.successBg },
  badgeTodo: { color: colors.danger, backgroundColor: colors.dangerBg },
  badgeOptional: { color: colors.muted, backgroundColor: colors.background },
  hint: { fontSize: 13, color: colors.muted, textAlign: 'center' },
});
