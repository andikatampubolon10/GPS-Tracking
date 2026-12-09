// Task lokasi harus didefinisikan di global scope sebelum aplikasi dirender, karena Android
// bisa menjalankannya tanpa UI (aplikasi ditutup atau setelah HP restart).
import './src/tracking/task';
import 'expo-router/entry';
