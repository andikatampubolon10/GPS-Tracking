'use client';

import { LogOut, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSession } from '@/components/session-provider';

export function DashboardHeader() {
  const { session, logout } = useSession();
  return (
    <header className="flex h-14 items-center justify-between border-b px-4">
      <div className="flex items-center gap-2 font-semibold">
        <MapPin className="size-5" />
        GPS Tracking Kurir
      </div>
      <div className="flex items-center gap-3 text-sm">
        <span className="text-muted-foreground">{session.user.name}</span>
        <Button variant="outline" size="sm" onClick={() => void logout()}>
          <LogOut />
          Keluar
        </Button>
      </div>
    </header>
  );
}
