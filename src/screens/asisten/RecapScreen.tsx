import { useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { AppHeader } from '../../components/AppHeader';
import { EmptyState } from '../../components/EmptyState';
import { FilterChips } from '../../components/FilterChips';
import { ProgressBar } from '../../components/ProgressBar';
import { barisRekap, LABEL_REKAP, type StatusRekap } from '../../features/asisten/rekap';
import { useIzinSesi } from '../../features/asisten/useIzinSesi';
import { StatusPill } from '../../components/StatusPill';
import { useCurrentAsisten, usePrakti } from '../../context/PraktiContext';
import { PracticumLoading } from '../../features/data-praktikum/PracticumLoading';
import { useStatusPresensi } from '../../features/presensi/useStatusPresensi';
import type { ScreenProps } from '../../navigation/types';
import { colors, radius, spacing, typography } from '../../theme';
import { formatJamDetik } from '../../utils/date';
import { cariSesi, sesiMilikAsisten, sesiUntukRekap } from '../../utils/selectors';
import { toTitleCase } from '../../utils/text';

type Tab = StatusRekap;

type Props = ScreenProps<'Recap'>;

export function RecapScreen({ navigation, route }: Props) {
  const asisten = useCurrentAsisten();
  const { currentUser, sesi, presensi, pesertaSesi, practicum } = usePrakti();
  const [tab, setTab] = useState<Tab>('tepat_waktu');
  const [pilihan, setPilihan] = useState<string | undefined>(route.params?.sesiId);
  const status = useStatusPresensi();

  const milik = practicum ? sesi : sesiMilikAsisten(sesi, asisten?.id ?? '');
  const aktif = (pilihan ? cariSesi(milik, pilihan) : undefined) ?? sesiUntukRekap(milik);
  const izin = useIzinSesi(aktif?.id, !!practicum);
  if (!asisten && currentUser?.role !== 'aslab') return null;
  if (status.loading || status.error || izin.loading || izin.error) {
    return <View style={styles.root}><AppHeader subtitle="Rekap Kehadiran" onBack={navigation.goBack} />
      <PracticumLoading error={status.error ?? izin.error} onRetry={() => { status.retry(); izin.retry(); }} /></View>;
  }

  if (!aktif) {
    return (
      <View style={styles.root}>
        <AppHeader subtitle="Rekap Kehadiran" onBack={navigation.goBack} />
        <EmptyState
          icon="clipboard-outline"
          title="Belum ada rekap"
          description="Rekap muncul setelah kamu membuka sesi."
        />
      </View>
    );
  }

  const praktikanList = pesertaSesi(aktif);
  const semua = barisRekap(aktif.id, praktikanList, presensi, izin.data);
  const total = praktikanList.length;
  const hadir = semua.filter(r => r.status === 'tepat_waktu' || r.status === 'terlambat' || r.status === 'diproses').length;
  const rows = semua.filter(r => r.status === tab);

  return (
    <View style={styles.root}>
      <AppHeader subtitle="Rekap Kehadiran" onBack={navigation.goBack} />
      {milik.length > 1 ? (
        <FilterChips
          options={milik.map((s) => ({ key: s.id, label: `${s.praktikum} ${s.kelas}` }))}
          selected={aktif.id}
          onSelect={setPilihan}
        />
      ) : null}
      <View style={styles.summary}>
        <View style={styles.summaryTop}>
          <Text style={styles.summaryTitle}>
            {aktif.praktikum} · Kelas {aktif.kelas}
          </Text>
          <StatusPill status={aktif.status} />
        </View>
        <Text style={styles.count}>
          {hadir}/{total} hadir
        </Text>
        <ProgressBar value={total === 0 ? 0 : hadir / total} />
      </View>
      <View style={styles.segment}>
        <FilterChips<Tab> options={(['tepat_waktu', 'terlambat', 'izin', 'belum', ...(semua.some(r => r.status === 'diproses') ? ['diproses' as const] : [])] as Tab[]).map(key => ({ key, label: `${LABEL_REKAP[key]} (${semua.filter(r => r.status === key).length})` }))} selected={tab} onSelect={setTab} />
      </View>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <EmptyState
            icon="people-outline"
            title={`Tidak ada praktikan: ${LABEL_REKAP[tab]}`}
          />
        }
        renderItem={({ item }) => (
          <View style={styles.row}>
            <View style={styles.rowText}>
              <Text style={styles.name}>{toTitleCase(item.nama)}</Text>
              <Text style={styles.nim}>{item.nim} · {LABEL_REKAP[item.status]}{item.status === 'terlambat' ? ` · ${item.menitTerlambat} menit` : ''}</Text>
            </View>
            {item.waktu ? <Text style={styles.time}>{formatJamDetik(item.waktu)}</Text> : null}
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  summary: {
    backgroundColor: colors.surface,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  summaryTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  summaryTitle: { ...typography.bodyBold, color: colors.textPrimary, flex: 1, marginRight: spacing.sm },
  count: { ...typography.title, color: colors.textPrimary },
  segment: { padding: spacing.lg },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, flexGrow: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowText: { flex: 1 },
  name: { ...typography.bodyBold, color: colors.textPrimary },
  nim: { ...typography.caption, color: colors.textSecondary },
  time: { ...typography.captionBold, color: colors.successText },
});
