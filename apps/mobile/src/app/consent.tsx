import { PRIVACY_POLICY_VERSION } from '@gps/shared';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, colors, ErrorText } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';

/**
 * Persetujuan tracking (UU PDP), wajib sebelum tracking dimulai.
 * Teks final perlu ditinjau oleh pihak legal organisasi.
 */
export default function ConsentScreen() {
  const { acceptConsent, signOut } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onAccept() {
    setLoading(true);
    setError(null);
    try {
      await acceptConsent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan persetujuan');
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>Persetujuan pelacakan lokasi</Text>
        <Text style={styles.version}>Versi kebijakan {PRIVACY_POLICY_VERSION}</Text>

        <Text style={styles.paragraph}>Aplikasi ini mengirim lokasi HP Anda ke organisasi selama Anda masih login:</Text>
        {[
          'Lokasi dikirim setiap 5 detik saat bergerak dan setiap 60 detik saat diam, 24 jam sehari, termasuk di luar jam kerja.',
          'Data yang dikirim: koordinat, akurasi, kecepatan, arah, persentase baterai, dan waktu.',
          'Pelacakan tetap berjalan saat aplikasi ditutup, layar mati, dan setelah HP dinyalakan ulang.',
          'Notifikasi "Tracking aktif" selalu tampil selama pelacakan berjalan.',
          'Pelacakan berhenti hanya ketika Anda logout.',
          'Data hanya dapat dilihat oleh admin organisasi.',
        ].map((item) => (
          <View key={item} style={styles.item}>
            <Text style={styles.bullet}>•</Text>
            <Text style={styles.itemText}>{item}</Text>
          </View>
        ))}

        <View style={{ height: 24 }} />
        <ErrorText>{error}</ErrorText>
        <Button title="Saya setuju" onPress={onAccept} loading={loading} />
        <View style={{ height: 12 }} />
        <Button title="Tidak setuju, keluar" variant="outline" onPress={() => void signOut()} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text },
  version: { fontSize: 13, color: colors.muted, marginTop: 4, marginBottom: 20 },
  paragraph: { fontSize: 15, color: colors.text, marginBottom: 12, lineHeight: 22 },
  item: { flexDirection: 'row', marginBottom: 8 },
  bullet: { width: 16, fontSize: 15, color: colors.text },
  itemText: { flex: 1, fontSize: 15, color: colors.text, lineHeight: 22 },
});
