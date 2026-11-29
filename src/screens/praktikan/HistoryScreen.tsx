import { Ionicons } from '@expo/vector-icons';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { AppHeader } from '../../components/AppHeader';
import { EmptyState } from '../../components/EmptyState';
import { StatusBadge } from '../../components/StatusBadge';
import { LABEL_DENDA, formatRupiah } from '../../features/pembayaran/kontrak';
import { useDenda } from '../../features/pembayaran/useDenda';
import { LABEL_REKAP } from '../../features/asisten/rekap';
import { useCurrentPraktikan, usePrakti } from '../../context/PraktiContext';
import { PracticumLoading } from '../../features/data-praktikum/PracticumLoading';
import { useStatusPresensi } from '../../features/presensi/useStatusPresensi';
import type { ScreenProps } from '../../navigation/types';
import { cardShadow, colors, radius, spacing, typography } from '../../theme';
import { formatJamDetik, formatTanggal } from '../../utils/date';
import { riwayatPraktikan } from '../../utils/selectors';

type Props = ScreenProps<'History'>;

export function HistoryScreen({ navigation }: Props) {
  const praktikan = useCurrentPraktikan();
  const { sesi, presensi, practicum, retryPracticum } = usePrakti();
  const status = useStatusPresensi();
  const denda = useDenda(praktikan?.id, !!practicum, 0);
  if (!praktikan) return null;

  // SRS-009: jangan tampilkan "Belum ada riwayat" sebelum data presensi benar-benar termuat.
  if (status.loading || status.error || denda.loading || denda.error) {
    return (
      <View style={styles.root}>
        <AppHeader subtitle="Riwayat Kehadiran" onBack={navigation.goBack} />
        <PracticumLoading error={status.error ?? denda.error} onRetry={() => { retryPracticum(); denda.retry(); }} />
      </View>
    );
  }

  const data = riwayatPraktikan(presensi, sesi, praktikan.id);

  return (
    <View style={styles.root}>
      <AppHeader subtitle="Riwayat Kehadiran" onBack={navigation.goBack} />
      <FlatList
        data={data}
        keyExtractor={(i) => i.sesi.id}
        contentContainerStyle={styles.list}
        ItemSeparatorComponent={() => <View style={styles.gap} />}
        ListEmptyComponent={
          <EmptyState
            icon="time-outline"
            title="Belum ada riwayat"
            description="Riwayat muncul setelah kamu melakukan presensi."
          />
        }
        renderItem={({ item }) => {
          const tagihan = denda.data.find(d => d.attendanceId === `${item.sesi.id}~${praktikan.id}`);
          return (
          <View style={styles.card}>
            <Ionicons name="checkmark-circle" size={28} color={colors.success} />
            <View style={styles.text}>
              <Text style={styles.title}>
                {item.sesi.praktikum} · Kelas {item.sesi.kelas}
              </Text>
              <Text style={styles.meta}>{formatTanggal(item.sesi.tanggal)}</Text>
              <Text style={styles.time}>Hadir pukul {formatJamDetik(item.presensi.waktuHadir)}</Text>
              <StatusBadge label={LABEL_REKAP[item.presensi.statusWaktu ?? 'diproses']} tone={item.presensi.statusWaktu === 'terlambat' ? 'warning' : item.presensi.statusWaktu ? 'success' : 'neutral'} />
              {item.presensi.statusWaktu === 'terlambat' && <Text style={styles.meta}>{item.presensi.menitTerlambat} menit melewati toleransi</Text>}
              {tagihan && <><Text style={styles.meta}>{formatRupiah(tagihan.nominal)}</Text><StatusBadge label={LABEL_DENDA[tagihan.status]} tone={tagihan.status === 'lunas' ? 'success' : tagihan.status === 'dibebaskan' ? 'neutral' : tagihan.status === 'gagal' ? 'danger' : 'warning'} /></>}
            </View>
          </View>
        ); }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing.lg, flexGrow: 1 },
  gap: { height: spacing.md },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
    ...cardShadow,
  },
  text: { flex: 1 },
  title: { ...typography.bodyBold, color: colors.textPrimary },
  meta: { ...typography.caption, color: colors.textSecondary },
  time: { ...typography.captionBold, color: colors.successText, marginTop: 2 },
});
