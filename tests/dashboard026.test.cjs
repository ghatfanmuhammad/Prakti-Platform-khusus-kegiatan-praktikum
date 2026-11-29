const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { ringkasDashboard, rentangPeriode } = require('./helpers/load-typescript.cjs')(path.resolve(__dirname,'../src/features/dashboard/ringkasan.ts'));
const now=Date.parse('2026-11-30T09:00:00+07:00');
const classes=[{id:'a',aslabUid:'owner',labId:'room',namaPraktikum:'BD'},{id:'b',aslabUid:'owner',labId:'room'},{id:'foreign',aslabUid:'other',labId:'room'}];
const peserta=[{classId:'a',uid:'one'},{classId:'a',uid:'two'},{classId:'b',uid:'one'},{classId:'foreign',uid:'foreign'}];
const session=(id,classId,status,tanggal='2026-11-30',mulai='08:00')=>({id,classId,status,tanggal,mulai,selesai:'10:00',labId:'room',ruang:'Room',praktikum:classId});
const sesi=[session('a~open','a','dibuka'),session('a~next','a','belum_dibuka','2026-12-01'),session('b~next','b','belum_dibuka','2026-12-02'),session('foreign~open','foreign','dibuka')];
const bill=(id,classId,status,nominal,tanggal='2026-11-30')=>({id,classId,status,nominal,tanggal,attendanceId:id});
const input={uid:'owner',classes,peserta,sesi,ruang:[{id:'room',nama:'Room',lat:-6,lng:107,radiusMeter:50}],pindah:[],denda:[bill('one','a','belum_dibayar',10000),bill('paid','b','lunas',20000),bill('waived','a','dibebaskan',30000),bill('foreign','foreign','lunas',999999),bill('old','a','lunas',40000,'2026-11-29')],periode:'hari',sekarang:now};
test('owner isolation, unique student counts, logical Labs sharing a room, current/next session and finance buckets',()=>{
 const r=ringkasDashboard(input);
 assert.equal(r.jumlahLab,2);assert.equal(r.jumlahPraktikan,2);assert.deepEqual(r.labs.map(l=>l.jumlahPraktikan),[2,1]);
 assert.deepEqual(r.labs[0].berlangsung.map(s=>s.id),['a~open']);assert.equal(r.labs[1].berlangsung.length,0);assert.equal(r.labs[0].berikutnya.id,'a~next');
 assert.equal(r.labs[0].room.lat,-6);assert.equal(r.labs[1].berikutnya.id,'b~next');
 assert.deepEqual(r.keuangan,{belumLunas:10000,lunas:20000,dibebaskan:30000});assert.equal(r.denda.length,3);
 assert.equal(r.kegiatan.some(k=>k.classId==='foreign'),false);
});
test('day/week/month use half-open WIB boundaries across Monday, month/year and leap day',()=>{
 for(const [period,date,start,end] of [['hari','2026-11-30T00:00:00+07:00','2026-11-30','2026-12-01'],['minggu','2026-11-29T23:59:59+07:00','2026-11-23','2026-11-30'],['minggu','2026-11-30T00:00:00+07:00','2026-11-30','2026-12-07'],['bulan','2026-12-31T23:59:59+07:00','2026-12-01','2027-01-01'],['bulan','2028-02-29T09:00:00+07:00','2028-02-01','2028-03-01']]) {
  const r=rentangPeriode(period,Date.parse(date));assert.equal(r.mulai,Date.parse(`${start}T00:00:00+07:00`));assert.equal(r.selesai,Date.parse(`${end}T00:00:00+07:00`));
 }
 const edge=rentangPeriode('hari',now);
 const fees=[edge.mulai-1,edge.mulai,edge.selesai-1,edge.selesai].map((ms,i)=>({...bill(String(i),'a','lunas',1),createdAt:{toMillis:()=>ms}}));
 assert.deepEqual(ringkasDashboard({...input,denda:fees}).denda.map(d=>d.id),['2','1']);
});
test('history follows actual session update times and owned transfer audit; empty data and unavailable locations are explicit',()=>{
 const stamp={toMillis:()=>now};
 const pindah=[{id:'ok',olehUid:'owner',dariClassId:'a',keClassId:'b',jenis:'asprak',waktu:stamp},{id:'foreign',olehUid:'other',dariClassId:'a',keClassId:'b',jenis:'praktikan',waktu:stamp},{id:'outside',olehUid:'owner',dariClassId:'a',keClassId:'foreign',jenis:'praktikan',waktu:stamp}];
 const r=ringkasDashboard({...input,pindah,waktuKegiatan:{'a~open':now-86400000}});
 assert.equal(r.kegiatan.some(k=>k.id==='sesi:a~open'),false);assert.equal(r.kegiatan.filter(k=>k.id.startsWith('pindah:')).length,1);
 const empty=ringkasDashboard({...input,uid:'nobody'});assert.deepEqual([empty.jumlahLab,empty.jumlahPraktikan,empty.denda.length,empty.kegiatan.length],[0,0,0,0]);
 const missing=ringkasDashboard({...input,ruang:[]});assert.equal(missing.labs[0].room,undefined);assert.equal(missing.labs[0].berlangsung.length,1);
});
test('assignment location overrides remain visible within their logical Lab; closed/current records update without fixtures in production',()=>{
 const first=ringkasDashboard({...input,sesi:[{...sesi[0],labId:'alternate',ruang:'Other room'}]});assert.equal(first.labs[0].berlangsung[0].ruang,'Other room');
 const closed=ringkasDashboard({...input,sesi:[{...sesi[0],status:'ditutup'}]});assert.equal(closed.labs[0].berlangsung.length,0);assert.equal(closed.labs[0].terakhir.status,'ditutup');
 assert.equal(ringkasDashboard({...input,peserta:[...peserta,{classId:'b',uid:'new'}]}).jumlahPraktikan,3);
});
