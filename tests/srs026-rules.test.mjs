import { before,after,test } from 'node:test';
import assert from 'node:assert/strict';
import { collection,doc,setDoc,updateDoc,getDocs,getDoc,query,where,onSnapshot,Timestamp } from 'firebase/firestore';
import { fixture,address,denied,emulatorOnly as options } from './helpers/rules-fixture.mjs';
const f=fixture('demo-prakti-srs026');const stops=[];let admin,lab,other,staff;
before(async()=>{if(!address)return;admin=await f.start();await f.users(admin,{lab:'aslab',other:'aslab',staff:'asprak'});
 for(const [id,uid] of [['a','lab'],['b','other']]) {
  await setDoc(doc(admin,`classes/${id}`),{aslabUid:uid,kode:id,namaLab:id,labId:'shared',participantCount:1});
  await setDoc(doc(admin,`participants/${id}~student`),{classId:id,uid:'student'});
  await setDoc(doc(admin,`denda/${id}~s~student`),{classId:id,praktikanId:'student',nominal:10000,status:'belum_dibayar',tanggal:'2026-11-30'});
  await setDoc(doc(admin,`riwayatPindah/${id}`),{olehUid:uid,dariClassId:id,keClassId:id,waktu:Timestamp.now()});
 }
 lab=f.client('lab');other=f.client('other');staff=f.client('staff');});
after(()=>{stops.forEach(stop=>stop());return f.close();});
test('Aslab dashboard queries return only owned Labs, roster, finance and transfer history; global/cross-Lab reads denied',options,async()=>{
 assert.deepEqual((await getDocs(query(collection(lab,'classes'),where('aslabUid','==','lab')))).docs.map(d=>d.id),['a']);
 for(const name of ['participants','denda']) {
  assert.equal((await getDocs(query(collection(lab,name),where('classId','==','a')))).size,1);
  await denied(getDocs(query(collection(lab,name),where('classId','==','b'))));await denied(getDocs(collection(lab,name)));
 }
 assert.equal((await getDocs(query(collection(lab,'riwayatPindah'),where('olehUid','==','lab')))).size,1);
 await denied(getDocs(collection(lab,'riwayatPindah')));await denied(getDoc(doc(other,'classes/a')));await denied(getDoc(doc(staff,'denda/a~s~student')));
});
function liveOnce(source,predicate,change,label) {return new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>{stop();reject(new Error(`Real-time dashboard update missing: ${label}`));},8000);
 const stop=onSnapshot(source,s=>{if(predicate(s)){clearTimeout(timer);resolve();}},err=>{clearTimeout(timer);reject(err);});
 stops.push(stop);
 Promise.resolve().then(change).catch(reject);
});}
test('owner listeners receive participant count, session status and fine payment/waiver changes in real time',options,async()=>{
 await liveOnce(query(collection(lab,'participants'),where('classId','==','a')),s=>s.size===2,()=>setDoc(doc(admin,'participants/a~new'),{classId:'a',uid:'new'}),'participants');
 await setDoc(doc(admin,'classes/a/sessions/s'),{status:'belum_dibuka'});
 await liveOnce(collection(lab,'classes/a/sessions'),s=>s.docs.some(d=>d.data().status==='dibuka'),()=>updateDoc(doc(admin,'classes/a/sessions/s'),{status:'dibuka'}),'session');
 for(const status of ['lunas','dibebaskan']) await liveOnce(query(collection(lab,'denda'),where('classId','==','a')),s=>s.docs.some(d=>d.data().status===status),()=>updateDoc(doc(admin,'denda/a~s~student'),{status}),status);
 await denied(updateDoc(doc(lab,'denda/a~s~student'),{status:'lunas'}));
});
