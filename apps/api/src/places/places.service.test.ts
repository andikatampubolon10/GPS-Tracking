import { describe, expect, it } from 'vitest';
import { toPlace } from './places.service';

describe('toPlace', () => {
  it('mengubah hasil Photon menjadi Place dengan bbox dinormalkan', () => {
    const place = toPlace({
      geometry: { coordinates: [106.8214547, -6.1957601] },
      properties: {
        osm_type: 'W',
        osm_id: 974882100,
        name: 'Grand Indonesia Shopping Town',
        street: 'Jalan Teluk Betung',
        district: 'Menteng',
        city: 'Jakarta',
        state: 'Jawa',
        extent: [106.8189891, -6.194555, 106.8227722, -6.1969697],
      },
    });
    expect(place).toEqual({
      id: 'W974882100',
      name: 'Grand Indonesia Shopping Town',
      label: 'Jalan Teluk Betung, Menteng, Jakarta, Jawa',
      lat: -6.1957601,
      lng: 106.8214547,
      bbox: [106.8189891, -6.1969697, 106.8227722, -6.194555],
    });
  });

  it('jalan tanpa nama tempat memakai nama jalan', () => {
    const place = toPlace({
      geometry: { coordinates: [106.8, -6.2] },
      properties: { osm_type: 'W', osm_id: 1, street: 'Jalan Kebon Kacang', city: 'Jakarta' },
    });
    expect(place).toMatchObject({ name: 'Jalan Kebon Kacang', label: 'Jakarta', bbox: null });
  });
});
