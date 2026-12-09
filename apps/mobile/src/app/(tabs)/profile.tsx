import type { KeptSample } from '@gps/shared';
import * as Application from 'expo-application';
import * as Device from 'expo-device';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, colors } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';
import { API_URL } from '@/lib/config';
import * as queue from '@/tracking/queue';
import { useTrackingStatus } from '@/tracking/use-tracking-status';

/** Profil kurir: data akun, info HP, info teknis untuk uji, dan logout. */
export default function ProfileScreen() {
  const { state, signOut } = useAuth();
  const { status } = useTrackingStatus();
  const [showTech, setShowTech] = useState(false);
  const [lastKept, setLastKept] = useState<KeptSample | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  // Koordinat terakhir hanya dibaca saat Info teknis dibuka, ikut ritme refresh status.
  useEffect(() => {
    if (!showTech) return;
    void queue.getValue<KeptSample>('lastKept').then(setLastKept);
  }, [showTech, status]);

  function confirmSignOut() {
    Alert.alert('Logout?', 'Pelacakan lokasi akan berhenti sampai Anda login lagi.', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Logout',
        style: 'destructive',
        onPress: () => {
          setSigningOut(true);
          void signOut();
        },
      },
    ]);
  }

  const user = state.status === 'signedIn' ? state.user : null;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>Profil</Text>

        <View style={styles.card}>
          <Text style={styles.name}>{user?.name}</Text>
          <Text style={styles.sub}>{user?.email}</Text>
          {user?.phone && <Text style={styles.sub}>{user.phone}</Text>}
        </View>

        <View style={styles.card}>
          <Text style={styles.section}>HP ini</Text>
          <Row label="Perangkat" value={[Device.manufacturer, Device.modelName].filter(Boolean).join(' ') || '—'} />
          <Row label="Android" value={Device.osVersion ?? '—'} />
          <Row label="Versi aplikasi" value={Application.nativeApplicationVersion ?? '—'} />
        </View>

        <View style={styles.card}>
          <Pressable accessibilityRole="button" onPress={() => setShowTech((v) => !v)} style={styles.toggle}>
            <Text style={styles.section}>Info teknis</Text>
            <Text style={styles.chevron}>{showTech ? '▲' : '▼'}</Text>
          </Pressable>
          {showTech && (
            <>
              <Row label="Tracking" value={status ? (status.tracking ? 'Aktif' : 'Tidak aktif') : '—'} />
              <Row label="GPS" value={status ? (status.gpsEnabled ? 'Menyala' : 'Mati') : '—'} />
              <Row label="Internet" value={status ? (status.online ? 'Terhubung' : 'Tidak ada') : '—'} />
              <Row label="Koordinat" value={lastKept ? `${lastKept.lat.toFixed(6)}, ${lastKept.lng.toFixed(6)}` : '—'} />
              <Row label="Lokasi terakhir" value={timeAgo(status?.lastFixAt ?? null)} />
              <Row label="Terkirim terakhir" value={timeAgo(status?.lastSentAt ?? null)} />
              <Row label="Antrian offline" value={status ? `${status.queued} titik` : '—'} />
              <Row label="Server" value={API_URL} />
            </>
          )}
        </View>

        <View style={styles.logout}>
          <Button title="Logout" variant="danger" onPress={confirmSignOut} loading={signingOut} />
          <Text style={styles.hint}>Logout akan menghentikan pelacakan lokasi.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function timeAgo(ms: number | null): string {
  if (!ms) return '—';
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `${s} detik lalu`;
  if (s < 3600) return `${Math.floor(s / 60)} menit lalu`;
  return `${Math.floor(s / 3600)} jam lalu`;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue} selectable>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flexGrow: 1, padding: 24, gap: 16 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text },
  card: {
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 4,
  },
  name: { fontSize: 18, fontWeight: '700', color: colors.text },
  sub: { fontSize: 15, color: colors.muted },
  section: { fontSize: 15, fontWeight: '600', color: colors.text, marginBottom: 4 },
  toggle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chevron: { fontSize: 12, color: colors.muted },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, gap: 12 },
  rowLabel: { fontSize: 14, color: colors.muted },
  rowValue: { fontSize: 14, color: colors.text, fontWeight: '500', flexShrink: 1, textAlign: 'right' },
  logout: { marginTop: 'auto', gap: 8 },
  hint: { fontSize: 13, color: colors.muted, textAlign: 'center' },
});
