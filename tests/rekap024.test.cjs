const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { barisRekap } = require('./helpers/load-typescript.cjs')(path.resolve(__dirname,'../src/features/asisten/rekap.ts'));
test('recap separates on-time, late, permission and absent; approval overrides display without adding attendance', () => {
  const people = ['ontime','late','permit','absent','processing'].map(id => ({ id, nama:id, nim:id }));
  const present = [{ praktikanId:'ontime',sesiId:'a~s',statusWaktu:'tepat_waktu' }, { praktikanId:'late',sesiId:'a~s',statusWaktu:'terlambat',menitTerlambat:2 }, { praktikanId:'processing',sesiId:'a~s' }];
  const approved = [{ praktikanId:'permit',sesiId:'a~s',status:'Disetujui' }];
  const before = JSON.stringify(present);
  assert.deepEqual(barisRekap('a~s',people,present,approved).map(r=>r.status),['tepat_waktu','terlambat','izin','belum','diproses']);
  assert.equal(JSON.stringify(present),before);
  assert.equal(barisRekap('a~s',people,present,[...approved,{ praktikanId:'late',sesiId:'a~s',status:'Disetujui' }])[1].status,'izin');
  assert.equal(barisRekap('a~s',people,present,[{praktikanId:'absent',sesiId:'a~s',status:'Ditolak'}])[3].status,'belum');
  assert.equal(barisRekap('a~s',people,present,[{praktikanId:'absent',sesiId:'other~s',status:'Disetujui'}])[3].status,'belum');
});
