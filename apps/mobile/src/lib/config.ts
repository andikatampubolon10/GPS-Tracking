/**
 * URL backend. Atur lewat EXPO_PUBLIC_API_URL di apps/mobile/.env.
 * Default 10.0.2.2 = localhost komputer dilihat dari emulator Android.
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:3000').replace(/\/$/, '');
