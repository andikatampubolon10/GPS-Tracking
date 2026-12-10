import { createHash } from 'node:crypto';
import { BadGatewayException, Inject, Injectable, Logger } from '@nestjs/common';
import type { Place, PlaceSearchQuery } from '@gps/shared';
import type { Redis } from 'ioredis';
import { ENV, type Env } from '../config/env';
import { REDIS } from '../redis/redis.module';

const CACHE_TTL_S = 24 * 60 * 60;
const TIMEOUT_MS = 6_000;
const LIMIT = 8;
/** Kira-kira wilayah Indonesia: [minLng, minLat, maxLng, maxLat]. */
const INDONESIA_BBOX = '94.5,-11.5,141.5,6.5';

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    osm_type?: string;
    osm_id?: number;
    name?: string;
    housenumber?: string;
    street?: string;
    locality?: string;
    district?: string;
    city?: string;
    county?: string;
    state?: string;
    extent?: [number, number, number, number];
  };
}

/**
 * Cari tempat (mal, jalan, kelurahan, kota) untuk memindahkan peta sebelum menggambar area.
 * Lewat api agar hasil bisa di-cache di Redis dan layanan gratis di belakangnya tidak dibebani.
 */
@Injectable()
export class PlacesService {
  private readonly logger = new Logger(PlacesService.name);

  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async search(query: PlaceSearchQuery): Promise<Place[]> {
    // Bias lokasi dibulatkan (~1 km) agar cache tetap efektif saat peta sedikit digeser.
    const lat = query.lat === undefined ? undefined : query.lat.toFixed(2);
    const lng = query.lng === undefined ? undefined : query.lng.toFixed(2);
    // Zoom dibatasi 12–16: di bawah 12 bias lokasi terlalu lemah, di atas 16 tempat di kota lain hilang.
    const zoom = String(Math.min(Math.max(Math.round(query.zoom ?? 14), 12), 16));
    const key = `places:${createHash('sha1').update(`${query.q.toLowerCase()}|${lat}|${lng}|${zoom}`).digest('hex')}`;
    const cached = await this.redis.get(key);
    if (cached) return JSON.parse(cached) as Place[];

    const url = new URL(this.env.GEOCODER_URL);
    url.searchParams.set('q', query.q);
    url.searchParams.set('limit', String(LIMIT));
    url.searchParams.set('bbox', INDONESIA_BBOX);
    if (lat && lng) {
      url.searchParams.set('lat', lat);
      url.searchParams.set('lon', lng);
      url.searchParams.set('zoom', zoom);
    }

    let features: PhotonFeature[];
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': 'gps-tracking-dashboard/1.0', accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      features = ((await res.json()) as { features?: PhotonFeature[] }).features ?? [];
    } catch (err) {
      this.logger.warn(`Pencarian lokasi gagal: ${String(err)}`);
      throw new BadGatewayException('Layanan pencarian lokasi sedang tidak bisa dihubungi');
    }

    const places = dedupe(features.map(toPlace).filter((p): p is Place => p !== null));
    await this.redis.set(key, JSON.stringify(places), 'EX', CACHE_TTL_S);
    return places;
  }
}

export function toPlace(f: PhotonFeature): Place | null {
  const p = f.properties;
  const [lng, lat] = f.geometry?.coordinates ?? [];
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  const street = p.street ? [p.street, p.housenumber].filter(Boolean).join(' ') : undefined;
  const name = p.name ?? street ?? p.locality ?? p.district ?? p.city;
  if (!name) return null;
  const label = unique([street, p.locality, p.district, p.city ?? p.county, p.state].filter(Boolean) as string[])
    .filter((part) => part !== name)
    .join(', ');
  // Photon: extent = [lng kiri, lat atas, lng kanan, lat bawah].
  const e = p.extent;
  const bbox: Place['bbox'] = e
    ? [Math.min(e[0], e[2]), Math.min(e[1], e[3]), Math.max(e[0], e[2]), Math.max(e[1], e[3])]
    : null;
  return { id: `${p.osm_type ?? '?'}${p.osm_id ?? `${lat},${lng}`}`, name, label, lat, lng, bbox };
}

function unique(parts: string[]): string[] {
  return parts.filter((part, i) => parts.indexOf(part) === i);
}

function dedupe(places: Place[]): Place[] {
  const seen = new Set<string>();
  return places.filter((p) => {
    const k = `${p.name}|${p.label}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
