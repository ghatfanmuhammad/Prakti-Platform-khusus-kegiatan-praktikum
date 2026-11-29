import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, getDocs, collection, query, where } from 'firebase/firestore';
import { address, fixture, denied, emulatorOnly as options } from './helpers/rules-fixture.mjs';
const f = fixture('demo-prakti-srs025');
const require = createRequire(import.meta.url), serverRequire = createRequire(new URL('../functions/package.json', import.meta.url));
const load = require('./helpers/load-typescript.cjs');
const sdk = serverRequire('firebase-admin/firestore');
const { initializeApp, deleteApp } = serverRequire('firebase-admin/app');
const { prosesPresensi, prosesIzinDisetujui } = load(new URL('../functions/src/denda-service.ts',import.meta.url).pathname, {'firebase-admin/firestore': sdk});
let admin, db, app, staff, student, outsider;
const edge = Date.parse('2026-11-30T08:05:00+07:00');
const present = uid => `a~s~${uid}`;
const seedAttendance = (uid, millis = edge + 1) => db.doc(`attendance/${present(uid)}`).set({ classId:'a',sessionId:'s',sesiId:'a~s',praktikanId:uid,waktuHadir:sdk.Timestamp.fromMillis(millis) });
const seedPermit = (uid,status='Disetujui') => db.doc(`izin/${uid}`).set({ sesiId:'a~s',praktikanId:uid,status });
const fine = async uid => (await db.doc(`denda/${present(uid)}`).get()).data();
before(async()=>{
  if (!address) return;
  admin=await f.start(); await f.users(admin,{lab:'aslab',staff:'asprak',student:'praktikan',other:'praktikan',outside:'asprak'});
  app=initializeApp({projectId:'demo-prakti-srs025'},'srs025-admin'); db=sdk.getFirestore(app);
  await db.doc('classes/a').set({aslabUid:'lab',namaPraktikum:'Basis Data',toleransiMenit:5,nominalDenda:10000});
  await db.doc('classes/a/schedules/j').set({mulai:'08:00'});
  await db.doc('classes/a/sessions/s').set({tanggal:'2026-11-30',scheduleId:'j',modul:'M1'});
  await db.doc('pengampu/a~staff').set({classId:'a',uid:'staff'});
  staff=f.client('staff');student=f.client('student');outsider=f.client('outside');
});
after(async()=>{await f.close();if(app)await deleteApp(app);});
test('exact deadline is on time; +1ms creates one invoice and freezes amount/classification across retries and config changes',options,async()=>{
  await seedAttendance('edge',edge); await prosesPresensi(db,present('edge'));
  assert.equal((await db.doc(`attendance/${present('edge')}`).get()).data().statusWaktu,'tepat_waktu');
  assert.equal(await fine('edge'),undefined);
  await seedAttendance('student'); await Promise.all(Array.from({length:4},()=>prosesPresensi(db,present('student'))));
  const first=await fine('student'); assert.equal(first.status,'belum_dibayar');assert.equal(first.nominal,10000);assert.equal(first.menitTerlambat,1);
  assert.equal(first.attendanceId,present('student'));assert.equal(first.praktikanId,'student');assert.equal(first.classId,'a');assert.equal(first.sessionId,'s');
  assert.equal(first.tanggal,'2026-11-30');assert.match(first.sesiNama,/Basis Data/);
  await db.doc('classes/a').update({nominalDenda:20000,toleransiMenit:120});
  await prosesPresensi(db,present('student')); assert.deepEqual(await fine('student'),first);
  assert.equal((await db.collection('denda').where('attendanceId','==',present('student')).get()).size,1);
  const before=(await db.doc(`attendance/${present('student')}`).get()).data();
  await db.doc(`denda/${present('student')}`).update({status:'lunas'}); await prosesPresensi(db,present('student'));
  assert.equal((await fine('student')).status,'lunas'); assert.deepEqual((await db.doc(`attendance/${present('student')}`).get()).data(),before);
  await db.doc('classes/a').update({nominalDenda:10000,toleransiMenit:5});
});
test('all permission/attendance event orders, repeated and concurrent deliveries converge to waived; permission never creates attendance',options,async()=>{
  await seedPermit('no-attendance'); await prosesIzinDisetujui(db,'no-attendance');
  assert.equal((await db.doc(`attendance/${present('no-attendance')}`).get()).exists,false);assert.equal(await fine('no-attendance'),undefined);
  for(const order of ['approval-first','attendance-first','approval-trigger-delayed','concurrent']) {
    const uid=order;
    if(order==='attendance-first') { await seedAttendance(uid);await prosesPresensi(db,present(uid));assert.equal((await fine(uid)).status,'belum_dibayar'); }
    await seedPermit(uid);
    if(order==='approval-first') await prosesIzinDisetujui(db,uid);
    if(order!=='attendance-first') await seedAttendance(uid);
    if(order==='concurrent') await Promise.all([prosesPresensi(db,present(uid)),prosesIzinDisetujui(db,uid)]);
    else { await prosesPresensi(db,present(uid));await prosesIzinDisetujui(db,uid); }
    assert.equal((await fine(uid)).status,'dibebaskan');
    await Promise.all([prosesPresensi(db,present(uid)),prosesIzinDisetujui(db,uid),prosesPresensi(db,present(uid))]);
    assert.equal((await fine(uid)).status,'dibebaskan');
    assert.equal((await db.collection('denda').where('attendanceId','==',present(uid)).get()).size,1);
  }
  await seedAttendance('rejected');await seedPermit('rejected','Ditolak'); await prosesIzinDisetujui(db,'rejected');await prosesPresensi(db,present('rejected'));
  assert.equal((await fine('rejected')).status,'belum_dibayar');
});
test('waiver tombstone preserves exemption even if permission record later disappears; paid invoices remain attendance-independent',options,async()=>{
  await db.doc('izin/approval-first').delete();
  await prosesPresensi(db,present('approval-first'));assert.equal((await fine('approval-first')).status,'dibebaskan');
  assert.equal((await fine('student')).status,'lunas');
});
test('only scoped staff and invoice owner can read; clients cannot forge classification, invoices or waiver',options,async()=>{
  for(const client of [student,staff,f.client('lab')]) assert.equal((await getDoc(doc(client,`denda/${present('student')}`))).exists(),true);
  await denied(getDoc(doc(f.client('other'),`denda/${present('student')}`)));
  await denied(getDoc(doc(outsider,`denda/${present('student')}`)));
  assert.equal((await getDocs(query(collection(student,'denda'),where('praktikanId','==','student')))).size,1);
  for(const client of [student,staff]) {
    await denied(updateDoc(doc(client,`attendance/${present('student')}`),{statusWaktu:'tepat_waktu',menitTerlambat:0}));
    await denied(setDoc(doc(client,'attendance/a~s~forged'),{classId:'a',sessionId:'s',sesiId:'a~s',praktikanId:'student',statusWaktu:'tepat_waktu'}));
    await denied(updateDoc(doc(client,`denda/${present('student')}`),{nominal:1,status:'lunas'}));
    await denied(deleteDoc(doc(client,`denda/${present('student')}`)));
    await denied(setDoc(doc(client,'pembebasanDenda/forged'),{attendanceId:present('student')}));
    await denied(getDoc(doc(client,`pembebasanDenda/${present('approval-first')}`)));
  }
});
test('missing Lab policy fails atomically and retries after configuration is available',options,async()=>{
  await seedAttendance('missing-policy');await db.doc('classes/a').update({nominalDenda:sdk.FieldValue.delete()});
  await assert.rejects(prosesPresensi(db,present('missing-policy')),/Nominal/);
  assert.equal(await fine('missing-policy'),undefined); assert.equal((await db.doc(`attendance/${present('missing-policy')}`).get()).data().statusWaktu,undefined);
  await db.doc('classes/a').update({nominalDenda:10000}); await prosesPresensi(db,present('missing-policy'));assert.equal((await fine('missing-policy')).nominal,10000);
});
