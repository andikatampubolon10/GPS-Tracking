import { Tabs } from 'expo-router/tabs';
import { type ColorValue, StyleSheet, View } from 'react-native';
import { colors } from '@/components/ui';

/** Dua tab saja: Beranda (status tracking) dan Profil (akun, info teknis, logout). */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Beranda', tabBarIcon: ({ color }) => <HomeIcon color={color} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profil', tabBarIcon: ({ color }) => <PersonIcon color={color} /> }} />
    </Tabs>
  );
}

// Ikon digambar dengan View agar tidak menambah dependensi ikon.
function HomeIcon({ color }: { color: ColorValue }) {
  return (
    <View style={icon.box}>
      <View style={[icon.roof, { borderBottomColor: color }]} />
      <View style={[icon.house, { backgroundColor: color }]} />
    </View>
  );
}

function PersonIcon({ color }: { color: ColorValue }) {
  return (
    <View style={icon.box}>
      <View style={[icon.head, { backgroundColor: color }]} />
      <View style={[icon.body, { backgroundColor: color }]} />
    </View>
  );
}

const icon = StyleSheet.create({
  box: { width: 24, height: 24, alignItems: 'center', justifyContent: 'flex-end' },
  roof: {
    width: 0,
    height: 0,
    borderLeftWidth: 11,
    borderRightWidth: 11,
    borderBottomWidth: 9,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  house: { width: 16, height: 11, borderBottomLeftRadius: 2, borderBottomRightRadius: 2 },
  head: { width: 10, height: 10, borderRadius: 5, marginBottom: 2 },
  body: { width: 20, height: 9, borderTopLeftRadius: 10, borderTopRightRadius: 10 },
});
