import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppHeader } from '../../components/AppHeader';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { FilterChips } from '../../components/FilterChips';
import { StatusPill } from '../../components/StatusPill';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/Toast';
import { useCurrentAslab, usePrakti } from '../../context/PraktiContext';
import { useLaboratorium } from '../../features/laboratorium/hooks';
import { useDashboard } from '../../features/dashboard/useDashboard';
import { ringkasDashboard, waktuDokumen, type PeriodeDashboard } from '../../features/dashboard/ringkasan';
import { LABEL_DENDA, formatRupiah, type Denda } from '../../features/pembayaran/kontrak';
import { formatPembayaranError, konfirmasiPembayaran } from '../../services/pembayaranService';
import type { ScreenProps } from '../../navigation/types';
import { colors, spacing, typography } from '../../theme';
import type { Sesi } from '../../types';
import { formatTanggal } from '../../utils/date';

const waktuSesi = (s: Sesi) => `${formatTanggal(s.tanggal)} · ${s.mulai}–${s.selesai} WIB`;
export function DashboardScreen({ navigation }: ScreenProps<'Dashboard'>) {
  const aslab = useCurrentAslab();
  const { practicum, retryPracticum } = usePrakti();
  const [periode, setPeriode] = useState<PeriodeDashboard>('hari');
  const [retry, setRetry] = useState(0);
  const [sekarang, setSekarang] = useState(()=>Date.now());
  const [diproses, setDiproses] = useState<string | null>(null);
  const toast = useToast();
  useEffect(()=>{ const timer=setInterval(()=>setSekarang(Date.now()),30000);return()=>clearInterval(timer); },[]);
  const rooms = useLaboratorium(!practicum);
  const owned = practicum?.classes.data.filter(c=>c.aslabUid === aslab?.id) ?? [];
  const data = useDashboard(practicum ? aslab?.id : undefined, owned.map(c=>c.id), retry);
  if (!aslab) return null;
  const muatUlang = () => { retryPracticum(); rooms.retry(); setRetry(n=>n+1); };
  const nama = new Map((practicum?.participants.data ?? []).map(p=>[p.uid, p.nama]));
  const menunggu = data.denda.data.filter(d=>d.status==='pending');
  // [SRS-028] Konfirmasi pembayaran manual oleh Aslab pemilik Lab (pengganti webhook Midtrans).
  async function putuskan(d: Denda, keputusan: 'lunas' | 'tolak') {
    if (diproses) return;
    setDiproses(d.id);
    try {
      await konfirmasiPembayaran(d.id, keputusan);
      toast.show(keputusan === 'lunas' ? 'Tagihan ditandai lunas.' : 'Pengajuan pembayaran ditolak.', keputusan === 'lunas' ? 'success' : 'info');
    } catch (err) {
      toast.show(formatPembayaranError(err), 'error');
    } finally {
      setDiproses(null);
    }
  }
  const tombolDenda = (d: Denda) => d.status==='pending' ? <View style={styles.actions}>
      <Button label={diproses===d.id?'Memproses...':'Terima'} icon="checkmark-circle-outline" disabled={diproses!==null} onPress={()=>void putuskan(d,'lunas')} style={styles.action} />
      <Button label="Tolak" icon="close-circle-outline" variant="outline" disabled={diproses!==null} onPress={()=>void putuskan(d,'tolak')} style={styles.action} />
    </View> : d.status==='belum_dibayar' || d.status==='gagal'
    ? <Button label={diproses===d.id?'Memproses...':'Tandai lunas (dibayar tunai)'} icon="cash-outline" variant="outline" disabled={diproses!==null} onPress={()=>void putuskan(d,'lunas')} />
    : null;
  const error = practicum?.error ?? practicum?.participants.error ?? rooms.error ?? data.denda.error ?? data.pindah.error;
  const loading = practicum?.loading || practicum?.participants.loading || rooms.loading || data.denda.loading || data.pindah.loading;
  const waktuKegiatan: Record<string, number> = {};
  for (const [classId, records] of Object.entries(practicum?.tree.data ?? {})) for (const s of records.sessions) {
    const ms=waktuDokumen(s.updatedAt) ?? waktuDokumen(s.createdAt);
    if(ms !== null) waktuKegiatan[`${classId}~${s.id}`]=ms;
  }
  const ringkas = ringkasDashboard({ uid:aslab.id,classes:owned,peserta:practicum?.participants.data ?? [],sesi:practicum?.sesi ?? [],ruang:rooms.data,
    denda:data.denda.data,pindah:data.pindah.data,waktuKegiatan,periode,sekarang });
  return <View style={styles.root}>
    <AppHeader subtitle="Dashboard Aslab" onBack={navigation.goBack} />
    {error ? <ErrorState message={error} onRetry={muatUlang} /> : loading ? <LoadingState label="Memuat dashboard Lab..." /> : !practicum || !ringkas.jumlahLab ?
      <EmptyState icon="business-outline" title="Belum ada Lab" description="Dashboard menampilkan data Firebase Lab milik Anda. Tambahkan Lab melalui Kelola Lab." /> :
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.stats}><Card style={styles.stat}><Text style={styles.number}>{ringkas.jumlahLab}</Text><Text style={styles.meta}>Lab saya</Text></Card>
          <Card style={styles.stat}><Text style={styles.number}>{ringkas.jumlahPraktikan}</Text><Text style={styles.meta}>Total praktikan</Text></Card></View>
        <Text style={styles.title}>Status dan jadwal Lab</Text>
        {ringkas.labs.map(lab=><Card key={lab.id} style={styles.card}>
          <Text style={styles.title}>{lab.namaLab ?? lab.kode} · {lab.namaPraktikum}</Text>
          <Text style={styles.meta}>{lab.jumlahPraktikan} praktikan · {lab.room?.nama ?? 'Lokasi belum diatur'}</Text>
          {lab.room && <Text style={styles.meta}>{lab.room.lat}, {lab.room.lng} · radius {lab.room.radiusMeter} m</Text>}
          {lab.berlangsung.length ? lab.berlangsung.map(s=><View key={s.id} style={styles.activity}>
            <StatusPill status={s.status} /><Text style={styles.body}>{s.modul ?? s.praktikum}</Text><Text style={styles.meta}>{waktuSesi(s)}</Text><Text style={styles.meta}>{s.ruang}</Text>
          </View>) : <StatusBadge label="Tidak ada sesi dibuka" tone="neutral" />}
          {lab.berikutnya ? <View style={styles.activity}><Text style={styles.body}>Berikutnya: {lab.berikutnya.modul ?? lab.berikutnya.praktikum}</Text>
            <StatusPill status={lab.berikutnya.status} /><Text style={styles.meta}>{waktuSesi(lab.berikutnya)}</Text><Text style={styles.meta}>{lab.berikutnya.ruang}</Text></View>
            : <Text style={styles.meta}>Belum ada jadwal sesi berikutnya.</Text>}
          {!lab.berlangsung.length && lab.terakhir && <View style={styles.activity}><Text style={styles.body}>Sesi terakhir</Text><StatusPill status={lab.terakhir.status} /><Text style={styles.meta}>{waktuSesi(lab.terakhir)}</Text></View>}
        </Card>)}
        <Text style={styles.title}>Filter riwayat (WIB)</Text>
        <FilterChips options={[{key:'hari',label:'Hari ini'},{key:'minggu',label:'Minggu ini'},{key:'bulan',label:'Bulan ini'}]} selected={periode} onSelect={setPeriode} />
        <Text style={styles.meta}>{new Date(ringkas.rentang.mulai+7*3600000).toISOString().slice(0,10)} s.d. {new Date(ringkas.rentang.selesai-1+7*3600000).toISOString().slice(0,10)}</Text>
        <Text style={styles.title}>Riwayat kegiatan</Text>{ringkas.kegiatan.length > 50 && <Text style={styles.meta}>Menampilkan 50 kegiatan terbaru pada periode ini.</Text>}
        {!ringkas.kegiatan.length ? <EmptyState icon="time-outline" title="Belum ada kegiatan pada periode ini" /> : ringkas.kegiatan.slice(0,50).map(k=><Card key={k.id} style={styles.card}>
          <Text style={styles.body}>{k.judul}</Text><Text style={styles.meta}>{k.detail}</Text><Text style={styles.meta}>{new Date(k.waktu).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} WIB</Text>
        </Card>)}
        <Text style={styles.title}>Menunggu konfirmasi pembayaran</Text>
        {!menunggu.length ? <Text style={styles.meta}>Tidak ada pengajuan pembayaran yang menunggu.</Text> : menunggu.map(d=><Card key={d.id} style={styles.card}>
          <Text style={styles.body}>{nama.get(d.praktikanId) ?? d.praktikanId}</Text><Text style={styles.meta}>{d.sesiNama} · {d.tanggal} · terlambat {d.menitTerlambat} menit</Text>
          <Text style={styles.body}>{formatRupiah(d.nominal)}</Text>{tombolDenda(d)}
        </Card>)}
        <Text style={styles.title}>Riwayat denda</Text>{ringkas.denda.length > 50 && <Text style={styles.meta}>Menampilkan 50 tagihan terbaru; total mencakup seluruh periode.</Text>}
        <Card style={styles.card}><Text style={styles.body}>Belum lunas: {formatRupiah(ringkas.keuangan.belumLunas)}</Text>
          <Text style={styles.meta}>Lunas: {formatRupiah(ringkas.keuangan.lunas)}</Text><Text style={styles.meta}>Dibebaskan: {formatRupiah(ringkas.keuangan.dibebaskan)}</Text></Card>
        {!ringkas.denda.length ? <EmptyState icon="receipt-outline" title="Belum ada denda pada periode ini" /> : ringkas.denda.slice(0,50).map(d=><Card key={d.id} style={styles.card}>
          <Text style={styles.body}>{d.sesiNama}</Text><Text style={styles.meta}>{d.tanggal} · {nama.get(d.praktikanId) ?? d.praktikanId} · {d.menitTerlambat} menit</Text><Text style={styles.body}>{formatRupiah(d.nominal)}</Text>
          <StatusBadge label={LABEL_DENDA[d.status]} tone={d.status==='lunas'?'success':d.status==='dibebaskan'?'neutral':d.status==='gagal'?'danger':'warning'} />
          {d.status!=='pending' && tombolDenda(d)}
        </Card>)}
      </ScrollView>}
  </View>;
}
const styles=StyleSheet.create({root:{flex:1,backgroundColor:colors.background},content:{padding:spacing.lg,gap:spacing.md,paddingBottom:spacing.xl},stats:{flexDirection:'row',flexWrap:'wrap',gap:spacing.sm},stat:{flexGrow:1,flexBasis:130},number:{...typography.display,color:colors.navy},title:{...typography.subtitle,color:colors.textPrimary},body:{...typography.bodyBold,color:colors.textPrimary},meta:{...typography.caption,color:colors.textSecondary},card:{gap:spacing.sm},actions:{flexDirection:'row',gap:spacing.sm},action:{flex:1},activity:{gap:spacing.xs,paddingTop:spacing.sm}});
