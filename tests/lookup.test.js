import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractLocationCode,
  lookupDesignTemp,
  allCities,
  cityById,
  checkGuards,
  haversineKm,
  MAX_MATCH_KM,
  MAX_ELEV_DIFF_M,
} from '../src/data/lookup.js';

test('extracts postal / ZIP codes from pasted addresses (no geocoding)', () => {
  assert.deepEqual(extractLocationCode('123 Main St, Gatineau QC J8T 3B5, Canada'), { kind: 'postal', fsa: 'J8T' });
  assert.deepEqual(extractLocationCode('j8t 3b5'), { kind: 'postal', fsa: 'J8T' });
  assert.deepEqual(extractLocationCode('K1A'), { kind: 'postal', fsa: 'K1A' });
  assert.deepEqual(extractLocationCode('1600 Pine St, Denver CO 80202'), { kind: 'zip', zip3: '802' });
  assert.deepEqual(extractLocationCode('80202-1234'), { kind: 'zip', zip3: '802' });
  assert.equal(extractLocationCode('no code here'), null);
});

test('Gatineau spot check: J8T resolves to −25 °C seed value', () => {
  const r = lookupDesignTemp('J8T 3B5');
  assert.equal(r.status, 'ok');
  assert.equal(r.city.id, 'gatineau-qc');
  assert.equal(r.city.designTempC, -25);
  assert.equal(r.matchedPrefix, 'J8');
});

test('lookup resolves metro prefixes, longest first', () => {
  assert.equal(lookupDesignTemp('K1A 0B1').city?.id, 'ottawa-on');
  assert.equal(lookupDesignTemp('J9H 5W8').city?.id, 'gatineau-qc'); // 3-char entry
  assert.equal(lookupDesignTemp('M5V 2T6').city?.id, 'toronto-on'); // 1-char entry
  assert.equal(lookupDesignTemp('80202').city?.id, 'denver-co');
  assert.equal(lookupDesignTemp('55401').city?.id, 'minneapolis-mn');
});

test('unmapped codes refuse to guess — guided picker path', () => {
  assert.deepEqual(lookupDesignTemp('S0K 4S4'), { status: 'no-match', code: 'S0K' }); // rural SK
  assert.deepEqual(lookupDesignTemp('59718'), { status: 'no-match', code: '597' }); // Bozeman MT
  assert.deepEqual(lookupDesignTemp('hello'), { status: 'no-code' });
});

test('guards refuse far or high/low prefix centroids', () => {
  const denver = /** @type {NonNullable<ReturnType<typeof cityById>>} */ (cityById('denver-co'));
  assert.deepEqual(checkGuards({ lat: denver.lat, lon: denver.lon, elevM: denver.elevM }, denver), { ok: true });
  const far = checkGuards({ lat: denver.lat + 1.0, lon: denver.lon, elevM: denver.elevM }, denver);
  assert.equal(far.ok, false);
  assert.equal(/** @type {{reason: string}} */ (far).reason, 'distance');
  const alpine = checkGuards({ lat: denver.lat, lon: denver.lon, elevM: denver.elevM + MAX_ELEV_DIFF_M + 1 }, denver);
  assert.equal(/** @type {{reason: string}} */ (alpine).reason, 'elevation');
  assert.ok(haversineKm(45.48, -75.7, 45.42, -75.7) < MAX_MATCH_KM);
});

test('seed provenance is visible: methodVersion 0, labeled approximation', () => {
  const r = lookupDesignTemp('J8T 3B5');
  assert.equal(r.city?.methodVersion, 0);
  assert.match(r.city?.definition ?? '', /approximation/i);
});

test('city list for the guided picker is grouped and non-trivial', () => {
  const cities = allCities();
  assert.ok(cities.length >= 90);
  assert.ok(cities.every((c) => typeof c.designTempC === 'number' && c.lat && c.lon));
  const first = cities[0];
  assert.equal(first.country, 'CA'); // CA sorts before US
});
