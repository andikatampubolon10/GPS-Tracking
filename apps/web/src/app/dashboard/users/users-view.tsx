'use client';

import type { CreateUserRequest, Role, User } from '@gps/shared';
import { KeyRound, Plus, Search, UserCheck, UserX } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { NativeSelect } from '@/components/ui/native-select';
import { useSession } from '@/components/session-provider';
import { formatDateTime } from '@/lib/format';

const ROLE_LABEL: Record<Role, string> = { admin: 'Admin', courier: 'Kurir' };

type Dialog = { kind: 'create' } | { kind: 'reset'; user: User } | { kind: 'toggle'; user: User };

/** Kelola akun kurir dan admin: tambah, nonaktifkan/aktifkan, reset password (W-06). */
export function UsersView() {
  const { api, session } = useSession();
  const [users, setUsers] = useState<User[]>([]);
  const [role, setRole] = useState<Role | ''>('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const load = useCallback(async () => {
    try {
      setUsers(await api<User[]>('users', { query: { role: role || undefined, q: q.trim() || undefined } }));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat akun');
    } finally {
      setLoading(false);
    }
  }, [api, role, q]);

  useEffect(() => {
    const id = setTimeout(() => void load(), 250);
    return () => clearTimeout(id);
  }, [load]);

  const closeDialog = useCallback(() => setDialog(null), []);
  const done = (message: string) => {
    setDialog(null);
    setNotice(message);
    void load();
  };

  return (
    <div className="mx-auto w-full max-w-5xl flex-1 space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Kelola akun</h1>
          <p className="text-sm text-muted-foreground">Akun kurir dipakai di aplikasi HP, akun admin di dashboard ini.</p>
        </div>
        <Button onClick={() => setDialog({ kind: 'create' })}>
          <Plus />
          Tambah akun
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama, email, telepon" className="pl-8" aria-label="Cari akun" />
        </div>
        <NativeSelect value={role} onChange={(e) => setRole(e.target.value as Role | '')} className="w-40" aria-label="Filter role">
          <option value="">Semua role</option>
          <option value="courier">Kurir</option>
          <option value="admin">Admin</option>
        </NativeSelect>
      </div>

      {notice && (
        <Alert>
          <AlertDescription className="flex items-center justify-between gap-2">
            {notice}
            <button type="button" className="text-xs underline" onClick={() => setNotice(null)}>
              Tutup
            </button>
          </AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="overflow-x-auto rounded-xl ring-1 ring-foreground/10">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Nama</th>
              <th className="px-3 py-2 font-medium">Email</th>
              <th className="px-3 py-2 font-medium">Telepon</th>
              <th className="px-3 py-2 font-medium">Role</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Dibuat</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                  Memuat…
                </td>
              </tr>
            )}
            {!loading && users.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                  Tidak ada akun.
                </td>
              </tr>
            )}
            {users.map((u) => (
              <tr key={u.id} className="border-t">
                <td className="px-3 py-2 font-medium">
                  {u.name}
                  {u.id === session.user.id && <span className="ml-1 text-xs text-muted-foreground">(Anda)</span>}
                </td>
                <td className="px-3 py-2">{u.email}</td>
                <td className="px-3 py-2">{u.phone ?? '—'}</td>
                <td className="px-3 py-2">{ROLE_LABEL[u.role]}</td>
                <td className="px-3 py-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      u.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-zinc-600'
                    }`}
                  >
                    {u.isActive ? 'Aktif' : 'Nonaktif'}
                  </span>
                </td>
                <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{formatDateTime(u.createdAt)}</td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'reset', user: u })}>
                      <KeyRound />
                      Reset password
                    </Button>
                    {u.id !== session.user.id && (
                      <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'toggle', user: u })}>
                        {u.isActive ? <UserX /> : <UserCheck />}
                        {u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {dialog?.kind === 'create' && (
        <CreateUserDialog onClose={closeDialog} onDone={(u) => done(`Akun ${u.name} dibuat.`)} />
      )}
      {dialog?.kind === 'reset' && (
        <ResetPasswordDialog user={dialog.user} onClose={closeDialog} onDone={() => done(`Password ${dialog.user.name} diganti.`)} />
      )}
      {dialog?.kind === 'toggle' && (
        <ToggleActiveDialog
          user={dialog.user}
          onClose={closeDialog}
          onDone={(u) => done(`Akun ${u.name} ${u.isActive ? 'diaktifkan' : 'dinonaktifkan'}.`)}
        />
      )}
    </div>
  );
}

function useSubmit<T>(action: () => Promise<T>, onDone: (r: T) => void) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setPending(true);
    setError(null);
    try {
      onDone(await action());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setPending(false);
    }
  };
  return { pending, error, submit };
}

function CreateUserDialog({ onClose, onDone }: { onClose: () => void; onDone: (u: User) => void }) {
  const { api } = useSession();
  const [form, setForm] = useState<CreateUserRequest>({ name: '', email: '', phone: '', password: '', role: 'courier' });
  const set = (k: keyof CreateUserRequest) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const { pending, error, submit } = useSubmit(
    () => api<User>('users', { method: 'POST', body: { ...form, phone: form.phone?.trim() || undefined } }),
    onDone,
  );

  return (
    <Modal title="Tambah akun" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Field id="name" label="Nama">
          <Input id="name" value={form.name} onChange={set('name')} required maxLength={120} autoFocus />
        </Field>
        <Field id="email" label="Email">
          <Input id="email" type="email" value={form.email} onChange={set('email')} required autoComplete="off" />
        </Field>
        <Field id="phone" label="Telepon (opsional)">
          <Input id="phone" type="tel" value={form.phone} onChange={set('phone')} maxLength={30} />
        </Field>
        <Field id="role" label="Role">
          <NativeSelect id="role" value={form.role} onChange={set('role')}>
            <option value="courier">Kurir (aplikasi HP)</option>
            <option value="admin">Admin (dashboard)</option>
          </NativeSelect>
        </Field>
        <Field id="password" label="Password awal (min. 8 karakter)">
          <Input id="password" type="text" value={form.password} onChange={set('password')} required minLength={8} autoComplete="new-password" />
        </Field>
        <FormFooter error={error} pending={pending} onClose={onClose} label="Simpan" />
      </form>
    </Modal>
  );
}

function ResetPasswordDialog({ user, onClose, onDone }: { user: User; onClose: () => void; onDone: () => void }) {
  const { api } = useSession();
  const [password, setPassword] = useState('');
  const { pending, error, submit } = useSubmit(
    () => api<null>(`users/${user.id}/reset-password`, { method: 'POST', body: { password } }),
    onDone,
  );
  return (
    <Modal title={`Reset password ${user.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Semua sesi akun ini akan dicabut.
          {user.role === 'courier' && ' Kurir harus login ulang di aplikasi dan tracking berhenti sampai login lagi.'}
        </p>
        <Field id="new-password" label="Password baru (min. 8 karakter)">
          <Input
            id="new-password"
            type="text"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
            autoComplete="new-password"
            autoFocus
          />
        </Field>
        <FormFooter error={error} pending={pending} onClose={onClose} label="Ganti password" />
      </form>
    </Modal>
  );
}

function ToggleActiveDialog({ user, onClose, onDone }: { user: User; onClose: () => void; onDone: (u: User) => void }) {
  const { api } = useSession();
  const activate = !user.isActive;
  const { pending, error, submit } = useSubmit(
    () => api<User>(`users/${user.id}`, { method: 'PATCH', body: { isActive: activate } }),
    onDone,
  );
  return (
    <Modal title={activate ? `Aktifkan ${user.name}?` : `Nonaktifkan ${user.name}?`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {activate
            ? 'Akun bisa dipakai login lagi.'
            : user.role === 'courier'
              ? 'Kurir tidak bisa login, aplikasinya logout otomatis dan tracking berhenti. Riwayat lokasinya tetap tersimpan.'
              : 'Admin ini tidak bisa login ke dashboard lagi.'}
        </p>
        <FormFooter
          error={error}
          pending={pending}
          onClose={onClose}
          label={activate ? 'Aktifkan' : 'Nonaktifkan'}
          destructive={!activate}
        />
      </form>
    </Modal>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

function FormFooter({
  error,
  pending,
  onClose,
  label,
  destructive,
}: {
  error: string | null;
  pending: boolean;
  onClose: () => void;
  label: string;
  destructive?: boolean;
}) {
  return (
    <>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="outline" onClick={onClose}>
          Batal
        </Button>
        <Button type="submit" disabled={pending} variant={destructive ? 'destructive' : 'default'}>
          {pending ? 'Menyimpan…' : label}
        </Button>
      </div>
    </>
  );
}
