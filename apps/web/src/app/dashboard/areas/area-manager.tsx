'use client';

import { GEOFENCE_COLORS, type Geofence, polygonSchema } from '@gps/shared';
import { Eye, EyeOff, PenLine, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AREA_FILL_LAYER, fitArea, setAreas } from '@/components/map/area-layers';
import { PlaceSearch } from '@/components/map/place-search';
import { type AreaDraw, setDrawColor, useAreaDraw } from '@/components/map/use-area-draw';
import { useMapLibre } from '@/components/map/use-maplibre';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { useSession } from '@/components/session-provider';
import { formatDateTime } from '@/lib/format';

type Mode =
  | { kind: 'idle' }
  /** Admin sedang mengklik titik-titik sudut (A-01). */
  | { kind: 'drawing' }
  /** Bentuk sudah ada di peta dan bisa digeser; isi nama dan warna lalu simpan (A-03, A-04). */
  | { kind: 'form'; featureId: string | number; editing: Geofence | null };

/** Gambar, edit, aktif/nonaktifkan, dan hapus area poligon (A-01..A-04). */
export function AreaManager({
  geofences,
  loading,
  error,
  reload,
}: {
  geofences: Geofence[];
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}) {
  const { api } = useSession();
  const container = useRef<HTMLDivElement>(null);
  const { map, lib, error: mapError } = useMapLibre(container);
  const draw = useAreaDraw(map);
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Geofence | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const fitted = useRef(false);
  const modeRef = useRef(mode);
  useEffect(() => {
    modeRef.current = mode;
  });

  const editingId = mode.kind === 'form' ? (mode.editing?.id ?? null) : null;

  // Area tersimpan digambar sebagai layer biasa; area yang sedang diedit disembunyikan.
  useEffect(() => {
    if (!map) return;
    setAreas(map, geofences, { hiddenId: editingId, selectedId });
  }, [map, geofences, editingId, selectedId]);

  // Saat pertama dibuka, tampilkan semua area dalam satu layar.
  useEffect(() => {
    if (!map || fitted.current || geofences.length === 0) return;
    fitted.current = true;
    const coords = geofences.flatMap((g) => g.area.coordinates[0]!);
    const lngs = coords.map((c) => c[0]);
    const lats = coords.map((c) => c[1]);
    map.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      { padding: 60, maxZoom: 16, duration: 0 },
    );
  }, [map, geofences]);

  // Klik area di peta = pilih area di daftar.
  useEffect(() => {
    if (!map) return;
    const onClick = (e: { features?: { properties: Record<string, unknown> }[] }) => {
      if (modeRef.current.kind !== 'idle') return;
      const id = e.features?.[0]?.properties.id;
      if (typeof id === 'string') setSelectedId(id);
    };
    const pointer = () => {
      if (modeRef.current.kind === 'idle') map.getCanvas().style.cursor = 'pointer';
    };
    const reset = () => {
      if (modeRef.current.kind === 'idle') map.getCanvas().style.cursor = '';
    };
    map.on('click', AREA_FILL_LAYER, onClick);
    map.on('mouseenter', AREA_FILL_LAYER, pointer);
    map.on('mouseleave', AREA_FILL_LAYER, reset);
    return () => {
      map.off('click', AREA_FILL_LAYER, onClick);
      map.off('mouseenter', AREA_FILL_LAYER, pointer);
      map.off('mouseleave', AREA_FILL_LAYER, reset);
    };
  }, [map]);

  // Poligon selesai digambar → pindah ke mode edit agar titik sudut bisa digeser, lalu tampilkan form.
  useEffect(() => {
    if (!draw) return;
    const onFinish = (id: string | number, ctx: { mode: string; action: string }) => {
      if (ctx.mode !== 'polygon' || ctx.action !== 'draw') return;
      draw.setMode('select');
      draw.selectFeature(id);
      setMode({ kind: 'form', featureId: id, editing: null });
    };
    // Bentuk yang sedang diedit tetap terpilih walau admin mengklik di luar area.
    const onDeselect = () => {
      const m = modeRef.current;
      if (m.kind === 'form' && draw.hasFeature(m.featureId)) draw.selectFeature(m.featureId);
    };
    // Esc saat menggambar membatalkan gambar.
    const onChange = (_ids: (string | number)[], type: string) => {
      if (type === 'delete' && modeRef.current.kind === 'drawing' && draw.getSnapshot().length === 0) {
        draw.setMode('polygon');
      }
    };
    draw.on('finish', onFinish);
    draw.on('deselect', onDeselect);
    draw.on('change', onChange);
    return () => {
      draw.off('finish', onFinish);
      draw.off('deselect', onDeselect);
      draw.off('change', onChange);
    };
  }, [draw]);

  const stopDrawing = useCallback(() => {
    if (draw) {
      draw.clear();
      draw.setMode('static');
    }
    setMode({ kind: 'idle' });
  }, [draw]);

  const startDrawing = () => {
    if (!draw) return;
    setNotice(null);
    setActionError(null);
    setSelectedId(null);
    draw.clear();
    draw.setMode('polygon');
    setMode({ kind: 'drawing' });
  };

  const startEditing = (area: Geofence) => {
    if (!draw || !map) return;
    setNotice(null);
    setActionError(null);
    setSelectedId(area.id);
    draw.clear();
    draw.setMode('select');
    const id = draw.getFeatureId();
    const [result] = draw.addFeatures([{ id, type: 'Feature', geometry: area.area, properties: { mode: 'polygon' } }]);
    if (result && !result.valid) {
      setActionError(`Bentuk area tidak bisa diedit: ${result.reason ?? 'tidak valid'}`);
      draw.setMode('static');
      return;
    }
    setDrawColor(draw, area.color);
    draw.selectFeature(id);
    fitArea(map, area);
    setMode({ kind: 'form', featureId: id, editing: area });
  };

  const onSaved = (message: string) => {
    stopDrawing();
    setNotice(message);
    void reload();
  };

  const toggleActive = async (area: Geofence) => {
    setActionError(null);
    try {
      await api(`geofences/${area.id}`, { method: 'PATCH', body: { isActive: !area.isActive } });
      setNotice(area.isActive ? `Area "${area.name}" dinonaktifkan. Kurir tidak lagi dicek terhadap area ini.` : `Area "${area.name}" diaktifkan.`);
      void reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal mengubah area');
    }
  };

  const remove = async (area: Geofence) => {
    try {
      await api(`geofences/${area.id}`, { method: 'DELETE' });
      setConfirmDelete(null);
      if (selectedId === area.id) setSelectedId(null);
      setNotice(`Area "${area.name}" dihapus. Riwayat masuk/keluar area ini tetap tersimpan.`);
      void reload();
    } catch (err) {
      setConfirmDelete(null);
      setActionError(err instanceof Error ? err.message : 'Gagal menghapus area');
    }
  };

  const busy = mode.kind !== 'idle';

  return (
    <div className="grid flex-1 grid-cols-1 md:grid-cols-[340px_1fr]">
      <aside className="flex max-h-[50vh] flex-col border-b md:max-h-none md:border-r md:border-b-0">
        {mode.kind === 'idle' && (
          <>
            <div className="space-y-3 border-b p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-medium">Area</h2>
                  <p className="text-xs text-muted-foreground">
                    {geofences.filter((g) => g.isActive).length} aktif dari {geofences.length} area
                  </p>
                </div>
                <Button size="sm" onClick={startDrawing} disabled={!draw}>
                  <Plus />
                  Gambar area
                </Button>
              </div>
              {notice && (
                <Alert>
                  <AlertDescription className="text-xs">{notice}</AlertDescription>
                </Alert>
              )}
              {actionError && (
                <Alert variant="destructive">
                  <AlertDescription className="text-xs">{actionError}</AlertDescription>
                </Alert>
              )}
            </div>
            <ul className="flex-1 overflow-y-auto">
              {loading && <li className="p-4 text-sm text-muted-foreground">Memuat area…</li>}
              {error && <li className="p-4 text-sm text-destructive">{error}</li>}
              {!loading && !error && geofences.length === 0 && (
                <li className="space-y-1 p-4 text-sm text-muted-foreground">
                  <p>Belum ada area.</p>
                  <p>Cari lokasinya lewat kotak cari di peta, klik &quot;Gambar area&quot;, lalu klik titik-titik sudut area.</p>
                </li>
              )}
              {geofences.map((g) => (
                <li key={g.id} className={`border-b ${g.id === selectedId ? 'bg-muted' : ''}`}>
                  <div className="flex items-center gap-2 px-4 py-3">
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      onClick={() => {
                        setSelectedId(g.id);
                        if (map) fitArea(map, g);
                      }}
                    >
                      <span
                        className="size-3.5 shrink-0 rounded-sm ring-1 ring-black/10"
                        style={{ backgroundColor: g.color, opacity: g.isActive ? 1 : 0.35 }}
                      />
                      <span className="min-w-0">
                        <span className={`block truncate text-sm font-medium ${g.isActive ? '' : 'text-muted-foreground'}`}>
                          {g.name}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {g.isActive ? 'Aktif' : 'Nonaktif'} · {g.area.coordinates[0]!.length - 1} titik · diubah{' '}
                          {formatDateTime(g.updatedAt)}
                        </span>
                      </span>
                    </button>
                    <IconButton label="Edit bentuk dan nama" onClick={() => startEditing(g)} disabled={!draw}>
                      <PenLine />
                    </IconButton>
                    <IconButton label={g.isActive ? 'Nonaktifkan' : 'Aktifkan'} onClick={() => void toggleActive(g)}>
                      {g.isActive ? <EyeOff /> : <Eye />}
                    </IconButton>
                    <IconButton label="Hapus" onClick={() => setConfirmDelete(g)} danger>
                      <Trash2 />
                    </IconButton>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}

        {mode.kind === 'drawing' && (
          <div className="space-y-3 p-4 text-sm">
            <h2 className="font-medium">Gambar area baru</h2>
            <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
              <li>Bila perlu, cari lokasinya dulu lewat kotak cari di peta.</li>
              <li>Klik di peta untuk setiap titik sudut area (minimal 3).</li>
              <li>Klik titik pertama, klik dua kali titik terakhir, atau tekan Enter untuk menutup area.</li>
              <li>Garis tidak boleh saling memotong; titik yang membuat garis memotong tidak akan ditambahkan.</li>
            </ol>
            <p className="text-xs text-muted-foreground">Geser dan perbesar peta seperti biasa saat menggambar. Tekan Esc untuk mengulang.</p>
            <Button variant="outline" className="w-full" onClick={stopDrawing}>
              Batal
            </Button>
          </div>
        )}

        {mode.kind === 'form' && draw && (
          <AreaForm
            key={String(mode.featureId)}
            draw={draw}
            featureId={mode.featureId}
            editing={mode.editing}
            usedColors={geofences.map((g) => g.color)}
            onCancel={stopDrawing}
            onRedraw={startDrawing}
            onSaved={onSaved}
          />
        )}
      </aside>

      <section className="relative min-h-[55vh] md:min-h-0">
        <div className="absolute inset-0">
          <div ref={container} className="h-full w-full" />
        </div>
        {mapError && (
          <div className="absolute inset-0 flex items-center justify-center bg-muted/60 p-4 text-sm text-muted-foreground">
            {mapError}
          </div>
        )}
        <PlaceSearch map={map} lib={lib} className="absolute top-3 left-3 z-20" />
        {busy && (
          <div className="pointer-events-none absolute top-3 right-3 z-10 hidden lg:block rounded-full bg-background/95 px-3 py-1.5 text-xs font-medium shadow ring-1 ring-foreground/10">
            {mode.kind === 'drawing' ? 'Mode gambar: klik titik-titik sudut area' : 'Geser titik sudut untuk mengubah bentuk'}
          </div>
        )}
      </section>

      {confirmDelete && (
        <Modal title="Hapus area?" onClose={() => setConfirmDelete(null)}>
          <p className="text-sm text-muted-foreground">
            Area <span className="font-medium text-foreground">{confirmDelete.name}</span> akan dihapus dan kurir tidak lagi dicek
            terhadap area ini. Riwayat masuk/keluar yang sudah tercatat tetap tersimpan. Bila hanya ingin menghentikan sementara,
            pilih nonaktifkan.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmDelete(null)}>
              Batal
            </Button>
            <Button variant="destructive" onClick={() => void remove(confirmDelete)}>
              Hapus area
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Nama dan warna area, lalu simpan bentuk yang sedang ada di Terra Draw (A-02, A-03). */
function AreaForm({
  draw,
  featureId,
  editing,
  usedColors,
  onCancel,
  onRedraw,
  onSaved,
}: {
  draw: AreaDraw;
  featureId: string | number;
  editing: Geofence | null;
  usedColors: string[];
  onCancel: () => void;
  onRedraw: () => void;
  onSaved: (message: string) => void;
}) {
  const { api } = useSession();
  const [name, setName] = useState(editing?.name ?? '');
  const [color, setColor] = useState(
    () => editing?.color ?? GEOFENCE_COLORS.find((c) => !usedColors.includes(c)) ?? GEOFENCE_COLORS[0],
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDrawColor(draw, color);
  }, [draw, color]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const geometry = draw.getSnapshotFeature(featureId)?.geometry;
    const parsed = polygonSchema.safeParse(geometry);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Bentuk area tidak valid');
      return;
    }
    if (!name.trim()) {
      setError('Nama area wajib diisi');
      return;
    }
    setSaving(true);
    try {
      const body = { name: name.trim(), color, area: parsed.data };
      if (editing) {
        await api(`geofences/${editing.id}`, { method: 'PATCH', body });
        onSaved(`Area "${body.name}" disimpan. Status kurir dihitung ulang dengan bentuk baru pada titik GPS berikutnya.`);
      } else {
        await api('geofences', { method: 'POST', body });
        onSaved(`Area "${body.name}" dibuat. Kurir yang masuk area ini akan ditandai "Sudah sampai".`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan area');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4 p-4 text-sm">
      <div>
        <h2 className="font-medium">{editing ? 'Edit area' : 'Area baru'}</h2>
        <p className="text-xs text-muted-foreground">
          Geser titik sudut untuk mengubah bentuk, geser titik kecil di tengah garis untuk menambah sudut, atau klik kanan titik
          sudut untuk menghapusnya.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="area-name">Nama area</Label>
        <Input
          id="area-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="mis. Gudang Medan"
          maxLength={80}
          autoFocus
          required
        />
      </div>

      <fieldset className="space-y-1.5">
        <legend className="text-sm leading-none font-medium">Warna</legend>
        <div className="flex flex-wrap gap-2 pt-1.5">
          {GEOFENCE_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              className={`size-7 rounded-full ring-offset-2 transition ${color === c ? 'ring-2 ring-foreground' : 'ring-1 ring-black/10'}`}
              style={{ backgroundColor: c }}
              aria-label={`Warna ${c}`}
              aria-pressed={color === c}
            />
          ))}
        </div>
      </fieldset>

      {error && (
        <Alert variant="destructive">
          <AlertDescription className="text-xs">{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col gap-2">
        <Button type="submit" disabled={saving}>
          {saving ? 'Menyimpan…' : 'Simpan area'}
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" onClick={onRedraw} disabled={saving}>
            Gambar ulang
          </Button>
          <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
            Batal
          </Button>
        </div>
      </div>
    </form>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={`rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-background disabled:opacity-40 [&_svg]:size-4 ${
        danger ? 'hover:text-destructive' : 'hover:text-foreground'
      }`}
    >
      {children}
    </button>
  );
}
