import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, colors } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';

/**
 * Layar utama kurir. Indikator status (M-07) dan tracking background (M-03..M-06)
 * disambungkan di fase 2; untuk sekarang statusnya masih statis.
 */
export default function HomeScreen() {
  const { state, signOut } = useAuth();
  const name = state.status === 'signedIn' ? state.user.name : '';

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <Text style={styles.greeting}>Halo, {name}</Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Status tracking</Text>
          <StatusRow label="Tracking" value="Belum aktif (fase 2)" />
          <StatusRow label="GPS" value="—" />
          <StatusRow label="Internet" value="—" />
          <StatusRow label="Antrian offline" value="—" />
        </View>

        <View style={{ flex: 1 }} />
        <Text style={styles.hint}>Logout akan menghentikan pelacakan lokasi.</Text>
        <Button title="Logout" variant="outline" onPress={() => void signOut()} />
      </View>
    </SafeAreaView>
  );
}

function StatusRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flex: 1, padding: 24 },
  greeting: { fontSize: 22, fontWeight: '700', color: colors.text, marginBottom: 20 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
  },
  cardTitle: { fontSize: 16, fontWeight: '600', color: colors.text, marginBottom: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 },
  rowLabel: { fontSize: 15, color: colors.muted },
  rowValue: { fontSize: 15, color: colors.text, fontWeight: '500' },
  hint: { fontSize: 13, color: colors.muted, textAlign: 'center', marginBottom: 12 },
});
