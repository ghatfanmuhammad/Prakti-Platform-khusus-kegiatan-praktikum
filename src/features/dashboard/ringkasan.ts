import type { Participant, PracticumClass, RiwayatPindah } from '../data-praktikum/models';
import type { Laboratorium } from '../laboratorium/models';
import { aktivitasLab } from '../laboratorium/aktivitas';
import type { Denda } from '../pembayaran/kontrak';
import type { Sesi } from '../../types';

export type PeriodeDashboard = 'hari' | 'minggu' | 'bulan';
const HARI = 86400000, WIB = 7 * 3600000;
export function rentangPeriode(periode: PeriodeDashboard, sekarang: number) {
  const local = new Date(sekarang + WIB);
  let mulai = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - WIB;
  let selesai = mulai + HARI;
  if (periode === 'minggu') { mulai -= ((local.getUTCDay() + 6) % 7) * HARI; selesai = mulai + 7 * HARI; }
  if (periode === 'bulan') {
    mulai = Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),1) - WIB;
    selesai = Date.UTC(local.getUTCFullYear(),local.getUTCMonth()+1,1) - WIB;
  }
  return { mulai, selesai };
}
export function waktuDokumen(value: unknown): number | null {
  if (value && typeof (value as { toMillis?: unknown }).toMillis === 'function') return (value as { toMillis: () => number }).toMillis();
  return null;
}
const jamSesi = (s: Sesi) => Date.parse(`${s.tanggal}T${s.mulai}:00+07:00`);

export function ringkasDashboard(input: {
  uid: string; classes: PracticumClass[]; peserta: Participant[]; sesi: Sesi[]; ruang: Laboratorium[];
  denda: Denda[]; pindah: RiwayatPindah[]; waktuKegiatan?: Record<string, number>;
  periode: PeriodeDashboard; sekarang: number;
}) {
  const classes = input.classes.filter(c => c.aslabUid === input.uid);
  const ids = new Set(classes.map(c => c.id));
  const peserta = input.peserta.filter(p => ids.has(p.classId));
  const sesi = input.sesi.filter(s => !!s.classId && ids.has(s.classId));
  const rentang = rentangPeriode(input.periode,input.sekarang);
  const dalamPeriode = (ms: number) => ms >= rentang.mulai && ms < rentang.selesai;
  const denda = input.denda.filter(d => ids.has(d.classId) && dalamPeriode(waktuDokumen(d.createdAt) ?? Date.parse(`${d.tanggal}T00:00:00+07:00`)))
    .sort((a,b) => (waktuDokumen(b.createdAt) ?? Date.parse(b.tanggal)) - (waktuDokumen(a.createdAt) ?? Date.parse(a.tanggal)));
  const labs = classes.map(c => {
    const room = input.ruang.find(r => r.id === c.labId);
    const daftar = sesi.filter(s => s.classId === c.id);
    // Reuse the Lab activity selector while keeping logical groups sharing a room isolated.
    const aktivitas = room ? aktivitasLab(room,daftar,input.sekarang,'+07:00',c.id) : {
      berlangsung: daftar.filter(s => s.status === 'dibuka'),
      berikutnya: [...daftar].filter(s => s.status === 'belum_dibuka' && Date.parse(`${s.tanggal}T${s.selesai}:00+07:00`) >= input.sekarang).sort((a,b)=>jamSesi(a)-jamSesi(b))[0] ?? null,
    };
    return { ...c, room, ...aktivitas, terakhir: [...daftar].filter(s=>s.status === 'ditutup').sort((a,b)=>jamSesi(b)-jamSesi(a))[0] ?? null, jumlahPraktikan: new Set(peserta.filter(p=>p.classId === c.id).map(p=>p.uid)).size };
  });
  const kegiatan = [
    ...sesi.map(s => ({ id:`sesi:${s.id}`, waktu:input.waktuKegiatan?.[s.id] ?? jamSesi(s), judul:`${s.praktikum} · ${s.modul ?? s.kelas}`, detail:`Sesi ${s.status === 'dibuka' ? 'dibuka' : s.status === 'ditutup' ? 'ditutup' : 'direncanakan'} · ${s.ruang}`, classId:s.classId! })),
    ...input.pindah.filter(p=>p.olehUid === input.uid && ids.has(p.dariClassId) && ids.has(p.keClassId)).flatMap(p=> {
      const waktu = waktuDokumen(p.waktu);
      return waktu === null ? [] : [{ id:`pindah:${p.id}`, waktu, judul:`Pemindahan ${p.jenis === 'asprak' ? 'Asprak' : 'Praktikan'}`,detail:`${p.dariClassId} → ${p.keClassId}`,classId:p.keClassId }];
    }),
  ].filter(k=>dalamPeriode(k.waktu)).sort((a,b)=>b.waktu-a.waktu);
  const jumlah = (status: Denda['status'][]) => denda.filter(d=>status.includes(d.status)).reduce((total,d)=>total+d.nominal,0);
  return { labs, jumlahLab:labs.length, jumlahPraktikan:new Set(peserta.map(p=>p.uid)).size, kegiatan, denda,
    keuangan:{ belumLunas:jumlah(['belum_dibayar','pending','gagal']), lunas:jumlah(['lunas']), dibebaskan:jumlah(['dibebaskan']) }, rentang };
}
