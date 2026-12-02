const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./helpers/load-typescript.cjs');
const { hitungKeterlambatan, mulaiSesiMs, pecahAttendanceId } = load(path.resolve(__dirname, '../functions/src/denda-policy.ts'));
const start = mulaiSesiMs('2026-11-30','08:00');
test('server lateness policy: early, exact boundary, +1ms, rounded minutes, zero/max tolerance', () => {
  for (const tolerance of [0,5,120]) {
    const edge = start + tolerance * 60000;
    for (const t of [start-1,edge-1,edge]) assert.deepEqual(hitungKeterlambatan(t,start,tolerance),{statusWaktu:'tepat_waktu',menitTerlambat:0});
    assert.deepEqual(hitungKeterlambatan(edge+1,start,tolerance),{statusWaktu:'terlambat',menitTerlambat:1});
    assert.equal(hitungKeterlambatan(edge+60000,start,tolerance).menitTerlambat,1);
    assert.equal(hitungKeterlambatan(edge+60001,start,tolerance).menitTerlambat,2);
  }
});
test('WIB start is independent of host timezone; invalid policies fail without invented defaults', () => {
  assert.equal(new Date(start).toISOString(),'2026-11-30T01:00:00.000Z');
  for (const x of [-1,121,1.5,undefined,NaN]) assert.throws(()=>hitungKeterlambatan(start,start,x));
  for (const [d,t] of [['2026-02-30','08:00'],['2026-11-30','24:00']]) assert.throws(()=>mulaiSesiMs(d,t));
  assert.throws(()=>hitungKeterlambatan(NaN,start,5));
  assert.throws(()=>pecahAttendanceId('a~b~../uid'));
  assert.deepEqual(pecahAttendanceId('a~s~u'),{classId:'a',sessionId:'s',praktikanId:'u'});
});
