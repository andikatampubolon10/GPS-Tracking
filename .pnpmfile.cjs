// drizzle-orm mendeklarasikan expo-sqlite sebagai peer opsional. Karena expo-sqlite ada di workspace
// (apps/mobile), pnpm menautkannya ke drizzle-orm milik api, sehingga image api ikut membawa seluruh
// Expo/React Native. Mobile tidak memakai drizzle, jadi peer ini aman dihapus.
module.exports = {
  hooks: {
    readPackage(pkg) {
      if (pkg.name === 'drizzle-orm') {
        if (pkg.peerDependencies) delete pkg.peerDependencies['expo-sqlite'];
        if (pkg.peerDependenciesMeta) delete pkg.peerDependenciesMeta['expo-sqlite'];
      }
      return pkg;
    },
  },
};
