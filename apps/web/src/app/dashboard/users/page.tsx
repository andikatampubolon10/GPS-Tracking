import type { Metadata } from 'next';
import { UsersView } from './users-view';

/** Isi halaman baru tampil setelah sesi dimuat di browser, jadi navigasi memang tidak instan. */
export const instant = false;

export const metadata: Metadata = { title: 'Kelola akun' };

export default function UsersPage() {
  return <UsersView />;
}
