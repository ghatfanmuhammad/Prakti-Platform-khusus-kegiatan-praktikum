import { before, after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as firestore from 'firebase/firestore';
import { doc, setDoc, getDoc, getDocs, collection, query, where, updateDoc, deleteDoc, onSnapshot, Timestamp, serverTimestamp } from 'firebase/firestore';
import { fixture, address, denied, emulatorOnly as options } from './helpers/rules-fixture.mjs';
const f = fixture('demo-prakti-srs024');
let admin, staff, outsider, student, lab;
before(async () => {
  if (!address) return;
  admin = await f.start(); await f.users(admin, { staff: 'asprak', outside: 'asprak', student: 'praktikan', lab: 'aslab', lab2: 'aslab' });
  const now = Timestamp.now();
  for (const [id, aslabUid] of [['a','lab'], ['b','lab2']]) {
    await setDoc(doc(admin, `classes/${id}`), { aslabUid, kode: id, namaPraktikum: id, participantCount: 1, scheduleCount: 1, sessionCount: 1, createdAt: now, updatedAt: now });
    await setDoc(doc(admin, `classes/${id}/schedules/j`), { hari: 'Senin', mulai: '08:00', selesai: '10:00', ruangan: 'Lab', sessionCount: 1, createdAt: now, updatedAt: now });
    await setDoc(doc(admin, `classes/${id}/sessions/s`), { scheduleId: 'j', tanggal: '2026-11-30', modul: 'M1', keterangan: '', asistenId: 'previous-staff', status: 'belum_dibuka', topik: null, createdAt: now, updatedAt: now });
  }
  await setDoc(doc(admin, 'pengampu/a~staff'), { classId: 'a', uid: 'staff' });
  await setDoc(doc(admin, 'participants/a~student'), { classId: 'a', uid: 'student', nama: 'Student', nim: '001' });
  staff = f.client('staff'); outsider = f.client('outside'); student = f.client('student'); lab = f.client('lab');
});
after(() => f.close());
const load = createRequire(import.meta.url)('./helpers/load-typescript.cjs');
const repository = db => load(fileURLToPath(new URL('../src/features/data-praktikum/repository.ts', import.meta.url)), { 'firebase/firestore': firestore, '../../services/firebase': { auth: { currentUser: { uid: 'staff' } }, db } });
function nextStatus(db, status, operation) {
  return new Promise((resolve,reject) => {
    const timer = setTimeout(() => { stop(); reject(new Error(`No real-time ${status}`)); }, 8000);
    const stop = onSnapshot(doc(db, 'classes/a/sessions/s'), snap => {
      if (snap.data()?.status === status) { clearTimeout(timer); stop(); resolve(snap.data()); }
    }, reject);
    Promise.resolve().then(operation).catch(reject);
  });
}
test('assigned Asprak manages existing sessions and schedules via production repository; open/close reaches student in real time', options, async () => {
  const api = repository(staff);
  await api.saveRecord('jadwal', 'a', 'j', { hari: 'Senin', mulai: '08:00', selesai: '10:00', ruangan: 'Lab Baru', labId: '' });
  assert.equal((await getDoc(doc(student, 'classes/a/schedules/j'))).data().ruangan, 'Lab Baru');
  await nextStatus(student, 'dibuka', () => api.changeSessionStatus('a','s','dibuka','Topik'));
  assert.match((await getDoc(doc(staff, 'sessionCodes/a~s'))).data().kode, /^\d{4}$/);
  await nextStatus(student, 'ditutup', () => api.changeSessionStatus('a','s','ditutup'));
  assert.equal((await getDoc(doc(admin, 'sessionCodes/a~s'))).exists(), false);
});
test('cross-Lab reads, unassigned writes, Lab configuration and participant distribution are denied', options, async () => {
  for (const path of ['classes/b','classes/b/schedules/j','classes/b/sessions/s']) await denied(getDoc(doc(staff,path)));
  await denied(getDocs(collection(staff, 'classes/b/sessions')));
  await denied(updateDoc(doc(outsider, 'classes/a/sessions/s'), { status: 'dibuka', updatedAt: serverTimestamp() }));
  await denied(updateDoc(doc(lab, 'classes/a/sessions/s'), { status: 'dibuka', updatedAt: serverTimestamp() }));
  await denied(updateDoc(doc(staff, 'classes/a'), { nominalDenda: 5000, updatedAt: serverTimestamp() }));
  await denied(deleteDoc(doc(staff, 'participants/a~student')));
  await denied(setDoc(doc(staff, 'pengampu/a~outside'), { classId: 'a', uid: 'outside' }));
  await denied(setDoc(doc(staff, 'laboratories/room'), { nama:'Lab',lat:0,lng:0,radiusMeter:50,aslabUid:'staff' }));
});
test('permission decision stays separate from attendance; revoked assignment loses recap/session/permission access', options, async () => {
  await setDoc(doc(admin, 'izin/i'), { sesiId: 'a~s', praktikanId: 'student', status: 'Menunggu', alasan: 'Sakit dan perlu istirahat' });
  await updateDoc(doc(staff, 'izin/i'), { status: 'Disetujui', reviewedByUid: 'staff', reviewedBy: 'Staff', updatedAt: serverTimestamp() });
  assert.equal((await getDocs(collection(admin, 'attendance'))).size,0);
  await setDoc(doc(admin, 'attendance/a~s~student'), { classId:'a',sesiId:'a~s',praktikanId:'student',waktuHadir:Timestamp.now() });
  assert.equal((await getDocs(query(collection(staff,'attendance'),where('classId','==','a')))).size,1);
  await deleteDoc(doc(admin,'pengampu/a~staff'));
  for (const path of ['classes/a','classes/a/schedules/j','classes/a/sessions/s','attendance/a~s~student','izin/i']) await denied(getDoc(doc(staff,path)));
});
