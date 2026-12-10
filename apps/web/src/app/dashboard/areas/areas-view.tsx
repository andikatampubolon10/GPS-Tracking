'use client';

import { useCallback, useState } from 'react';
import { useGeofences } from '@/lib/use-geofences';
import { useLiveCouriers } from '@/lib/use-live-couriers';
import { AreaEvents } from './area-events';
import { AreaManager } from './area-manager';

type Tab = 'areas' | 'events';

export function AreasView() {
  const [tab, setTab] = useState<Tab>('areas');
  const { geofences, loading, error, reload } = useGeofences();
  const [eventTick, setEventTick] = useState(0);
  const onArea = useCallback(() => setEventTick((n) => n + 1), []);
  // Socket yang sama dengan peta live: area dari admin lain dan event masuk/keluar langsung terlihat.
  const { couriers } = useLiveCouriers({ onGeofenceChanged: reload, onArea });

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-1 border-b px-4 py-2 text-sm" role="tablist">
        <TabButton active={tab === 'areas'} onClick={() => setTab('areas')}>
          Area di peta
        </TabButton>
        <TabButton active={tab === 'events'} onClick={() => setTab('events')}>
          Riwayat masuk/keluar
        </TabButton>
      </div>
      {tab === 'areas' ? (
        <AreaManager geofences={geofences} loading={loading} error={error} reload={reload} />
      ) : (
        <AreaEvents geofences={geofences} couriers={[...couriers.values()]} refreshKey={eventTick} />
      )}
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`rounded-lg px-3 py-1.5 transition-colors ${
        active ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:text-foreground'
      }`}
    >
      {children}
    </button>
  );
}
