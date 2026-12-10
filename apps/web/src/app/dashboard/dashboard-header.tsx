'use client';

import { Hexagon, History, LogOut, Map, MapPin, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { useSession } from '@/components/session-provider';

const NAV = [
  { href: '/dashboard', label: 'Peta live', icon: Map },
  { href: '/dashboard/history', label: 'Riwayat', icon: History },
  { href: '/dashboard/areas', label: 'Area', icon: Hexagon },
  { href: '/dashboard/users', label: 'Kelola akun', icon: Users },
] as const;

export function DashboardHeader() {
  const { session, logout } = useSession();
  const pathname = usePathname();
  return (
    <header className="flex h-14 items-center justify-between gap-4 border-b px-4">
      <div className="flex min-w-0 items-center gap-6">
        <div className="flex items-center gap-2 font-semibold whitespace-nowrap">
          <MapPin className="size-5" />
          <span className="hidden sm:inline">GPS Tracking Kurir</span>
        </div>
        <nav className="flex items-center gap-1 text-sm">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 whitespace-nowrap transition-colors ${
                  active ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon className="size-4" />
                <span className="hidden md:inline">{label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
      <div className="flex items-center gap-3 text-sm">
        <span className="hidden text-muted-foreground sm:inline">{session.user.name}</span>
        <Button variant="outline" size="sm" onClick={() => void logout()}>
          <LogOut />
          Keluar
        </Button>
      </div>
    </header>
  );
}
