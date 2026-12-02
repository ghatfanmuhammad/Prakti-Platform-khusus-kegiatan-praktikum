import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';

// Koreksi kehadiran oleh Asprak pengampu (koreksiPresensi).
const address = process.env.FIRESTORE_EMULATOR_HOST;
const options = { skip: !address && 'Local Firestore emulator required' };
const projectId = 'demo-prakti-koreksi-presensi';
const apps = [];
const denied = (op) => assert.rejects(op, (error) => error.code === 'permission-denied');
let admin, aslab, asprak, asprakLain, mhs, mhsLain;

function client(uid) {
  const app = initializeApp({ projectId, apiKey: 'demo-key', appId: 'demo-app' }, `koreksi-${apps.length}`);
  apps.push(app);
  const db = getFirestore(app);
  const url = new URL(`http://${address}`);
  connectFirestoreEmulator(db, url.hostname, Number(url.port), {
    mockUserToken: uid === 'owner' ? 'owner' : { sub: uid, email: `${uid}@example.test`, email_verified: true },
  });
  return db;
}

const now = () => Timestamp.now();

before(async () => {
  if (!address) return;
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
  const applied = await fetch(`http://${address}/emulator/v1/projects/${projectId}:securityRules`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: rules }] } }),
  });
  assert.equal(applied.ok, true, await applied.text());
  await fetch(`http://${address}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: 'DELETE' });

  admin = client('owner');
  const batch = writeBatch(admin);
  for (const [uid, role] of [['lab', 'aslab'], ['asp', 'asprak'], ['asp2', 'asprak'], ['mhs', 'praktikan'], ['mhs2', 'praktikan']]) {
    if (role !== 'praktikan') batch.set(doc(admin, 'staf_terdaftar', `${uid}@example.test`), { email: `${uid}@example.test`, role });
    batch.set(doc(admin, 'users', uid), { uid, role, email: `${uid}@example.test`, name: uid, nimOrCode: 'K-' + uid });
  }
  batch.set(doc(admin, 'classes/a'), { aslabUid: 'lab', kode: 'A', namaLab: 'Lab A', namaPraktikum: 'PPK', participantCount: 1, scheduleCount: 1, sessionCount: 2, createdAt: now(), updatedAt: now() });
  batch.set(doc(admin, 'classes/b'), { aslabUid: 'lab', kode: 'B', namaLab: 'Lab B', namaPraktikum: 'PPK', participantCount: 1, scheduleCount: 1, sessionCount: 1, createdAt: now(), updatedAt: now() });
  batch.set(doc(admin, 'classes/a/sessions/buka'), { scheduleId: 'j', tanggal: '2026-12-01', status: 'dibuka', createdAt: now(), updatedAt: now() });
  batch.set(doc(admin, 'classes/a/sessions/tutup'), { scheduleId: 'j', tanggal: '2026-11-24', status: 'ditutup', createdAt: now(), updatedAt: now() });
  batch.set(doc(admin, 'classes/a/sessions/nanti'), { scheduleId: 'j', tanggal: '2026-12-08', status: 'belum_dibuka', createdAt: now(), updatedAt: now() });
  batch.set(doc(admin, 'classes/b/sessions/buka'), { scheduleId: 'j', tanggal: '2026-12-01', status: 'dibuka', createdAt: now(), updatedAt: now() });
  batch.set(doc(admin, 'pengampu/a~asp'), { classId: 'a', uid: 'asp', nama: 'asp', kode: 'K-asp', createdAt: now(), updatedAt: now() });
  batch.set(doc(admin, 'pengampu/b~asp2'), { classId: 'b', uid: 'asp2', nama: 'asp2', kode: 'K-asp2', createdAt: now(), updatedAt: now() });
  batch.set(doc(admin, 'participants/a~mhs'), { classId: 'a', uid: 'mhs', nama: 'mhs', nim: '1' });
  batch.set(doc(admin, 'participants/b~mhs2'), { classId: 'b', uid: 'mhs2', nama: 'mhs2', nim: '2' });
  await batch.commit();

  aslab = client('lab');
  asprak = client('asp');
  asprakLain = client('asp2');
  mhs = client('mhs');
  mhsLain = client('mhs2');
});
after(async () => { await Promise.all(apps.map(deleteApp)); });

const isi = (overrides = {}) => ({
  classId: 'a',
  sesiId: 'a~buka',
  praktikanId: 'mhs',
  status: 'hadir',
  alasan: 'GPS bermasalah, hadir di lab',
  olehUid: 'asp',
  updatedAt: serverTimestamp(),
  ...overrides,
});

test('Asprak pengampu bisa membuat, mengubah, dan membatalkan koreksi pada sesi dibuka/ditutup', options, async () => {
  await setDoc(doc(asprak, 'koreksiPresensi/a~buka~mhs'), isi());
  await setDoc(doc(asprak, 'koreksiPresensi/a~buka~mhs'), isi({ status: 'tidak_hadir', alasan: 'Meninggalkan lab' }));
  assert.equal((await getDoc(doc(asprak, 'koreksiPresensi/a~buka~mhs'))).data().status, 'tidak_hadir');
  await setDoc(doc(asprak, 'koreksiPresensi/a~tutup~mhs'), isi({ sesiId: 'a~tutup' }));
  await deleteDoc(doc(asprak, 'koreksiPresensi/a~tutup~mhs'));
  assert.equal((await getDoc(doc(admin, 'koreksiPresensi/a~tutup~mhs'))).exists(), false);
});

test('input tidak valid, sesi belum dibuka, dan non-peserta ditolak', options, async () => {
  await denied(setDoc(doc(asprak, 'koreksiPresensi/a~nanti~mhs'), isi({ sesiId: 'a~nanti' })));
  await denied(setDoc(doc(asprak, 'koreksiPresensi/a~buka~mhs2'), isi({ praktikanId: 'mhs2' })));
  await denied(setDoc(doc(asprak, 'koreksiPresensi/a~buka~mhs'), isi({ status: 'izin' })));
  await denied(setDoc(doc(asprak, 'koreksiPresensi/a~buka~mhs'), isi({ alasan: '  ' })));
  await denied(setDoc(doc(asprak, 'koreksiPresensi/a~buka~mhs'), isi({ alasan: 'x'.repeat(201) })));
  await denied(setDoc(doc(asprak, 'koreksiPresensi/a~buka~mhs'), isi({ olehUid: 'lab' })));
  await denied(setDoc(doc(asprak, 'koreksiPresensi/a~buka~mhs'), isi({ ekstra: true })));
  await denied(setDoc(doc(asprak, 'koreksiPresensi/salah-id'), isi()));
  await denied(setDoc(doc(asprak, 'koreksiPresensi/a~hilang~mhs'), isi({ sesiId: 'a~hilang' })));
});

test('Asprak Lab lain, Aslab, dan praktikan tidak bisa menulis koreksi', options, async () => {
  await denied(setDoc(doc(asprakLain, 'koreksiPresensi/a~buka~mhs'), isi({ olehUid: 'asp2' })));
  await denied(setDoc(doc(aslab, 'koreksiPresensi/a~buka~mhs'), isi({ olehUid: 'lab' })));
  await denied(setDoc(doc(mhs, 'koreksiPresensi/a~buka~mhs'), isi({ olehUid: 'mhs' })));
  await setDoc(doc(asprak, 'koreksiPresensi/a~buka~mhs'), isi());
  await denied(deleteDoc(doc(asprakLain, 'koreksiPresensi/a~buka~mhs')));
  await denied(deleteDoc(doc(mhs, 'koreksiPresensi/a~buka~mhs')));
});

test('staf Lab membaca koreksi sesinya; praktikan hanya koreksi miliknya', options, async () => {
  await setDoc(doc(asprak, 'koreksiPresensi/a~buka~mhs'), isi());
  const sesiQuery = (db) => query(collection(db, 'koreksiPresensi'), where('classId', '==', 'a'), where('sesiId', '==', 'a~buka'));
  assert.equal((await getDocs(sesiQuery(asprak))).size, 1);
  assert.equal((await getDocs(sesiQuery(aslab))).size, 1);
  await denied(getDocs(sesiQuery(asprakLain)));
  await denied(getDocs(sesiQuery(mhs)));

  assert.equal((await getDocs(query(collection(mhs, 'koreksiPresensi'), where('praktikanId', '==', 'mhs')))).size, 1);
  assert.equal((await getDoc(doc(mhs, 'koreksiPresensi/a~buka~mhs'))).data().status, 'hadir');
  assert.equal((await getDocs(query(collection(mhsLain, 'koreksiPresensi'), where('praktikanId', '==', 'mhs2')))).size, 0);
  await denied(getDoc(doc(mhsLain, 'koreksiPresensi/a~buka~mhs')));
  await denied(getDocs(query(collection(mhsLain, 'koreksiPresensi'), where('praktikanId', '==', 'mhs'))));
});
