import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppHeader } from '../../components/AppHeader';
import { BottomSheet } from '../../components/BottomSheet';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { FilterChips } from '../../components/FilterChips';
import { ProgressBar } from '../../components/ProgressBar';
import { barisRekap, LABEL_REKAP, STATUS_HADIR, type StatusRekap } from '../../features/asisten/rekap';
import { useIzinSesi } from '../../features/asisten/useIzinSesi';
import { StatusPill } from '../../components/StatusPill';
import { useCurrentAsisten, usePrakti } from '../../context/PraktiContext';
import { PracticumLoading } from '../../features/data-praktikum/PracticumLoading';
import {
  ALASAN_MAX,
  formatKoreksiError,
  hapusKoreksi,
  LABEL_KOREKSI,
  simpanKoreksi,
  validasiKoreksi,
  type StatusKoreksi,
} from '../../features/presensi/koreksi';
import { useKoreksiSesi } from '../../features/presensi/useKoreksi';
import { useStatusPresensi } from '../../features/presensi/useStatusPresensi';
import type { ScreenProps } from '../../navigation/types';
import { colors, radius, spacing, typography } from '../../theme';
import { formatJamDetik } from '../../utils/date';
import { cariSesi, sesiMilikAsisten, sesiUntukRekap } from '../../utils/selectors';
import { toTitleCase } from '../../utils/text';

type Tab = StatusRekap;

type Props = ScreenProps<'Recap'>;

type Baris = ReturnType<typeof barisRekap>[number];

export function RecapScreen({ navigation, route }: Props) {
  const asisten = useCurrentAsisten();
  const { currentUser, sesi, presensi, pesertaSesi, practicum } = usePrakti();
  const [tab, setTab] = useState<Tab>('tepat_waktu');
  const [pilihan, setPilihan] = useState<string | undefined>(route.params?.sesiId);
  const status = useStatusPresensi();

  // Koreksi presensi
  const [target, setTarget] = useState<Baris | null>(null);
  const [statusKoreksi, setStatusKoreksi] = useState<StatusKoreksi>('hadir');
  const [alasan, setAlasan] = useState('');
  const [menyimpan, setMenyimpan] = useState(false);
  const [galatKoreksi, setGalatKoreksi] = useState<string | null>(null);

  const milik = practicum ? sesi : sesiMilikAsisten(sesi, asisten?.id ?? '');
  const aktif = (pilihan ? cariSesi(milik, pilihan) : undefined) ?? sesiUntukRekap(milik);
  const izin = useIzinSesi(aktif?.id, !!practicum);
  const koreksi = useKoreksiSesi(aktif, !!practicum);
  if (!asisten && currentUser?.role !== 'aslab') return null;
  if (status.loading || status.error || izin.loading || izin.error || koreksi.loading || koreksi.error) {
    return <View style={styles.root}><AppHeader subtitle="Rekap Kehadiran" onBack={navigation.goBack} />
      <PracticumLoading
        error={status.error ?? izin.error ?? koreksi.error}
        onRetry={() => { status.retry(); izin.retry(); koreksi.retry(); }}
      /></View>;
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
  const semua = barisRekap(aktif.id, praktikanList, presensi, izin.data, koreksi.data);
  const total = praktikanList.length;
  const hadir = semua.filter(r => STATUS_HADIR.includes(r.status)).length;
  const rows = semua.filter(r => r.status === tab);

  // Hanya Asprak (data nyata) yang bisa mengoreksi, setelah sesi dibuka. Aslab hanya melihat.
  const bisaKoreksi = !!asisten && !!practicum && aktif.status !== 'belum_dibuka';
  const tabs: Tab[] = [
    'tepat_waktu',
    'terlambat',
    'izin',
    'belum',
    ...(['hadir_koreksi', 'tidak_hadir_koreksi', 'diproses'] as const).filter(key => semua.some(r => r.status === key)),
  ];

  function bukaKoreksi(item: Baris) {
    setTarget(item);
    setStatusKoreksi(item.koreksi?.status ?? (item.status === 'belum' ? 'hadir' : 'tidak_hadir'));
    setAlasan(item.koreksi?.alasan ?? '');
    setGalatKoreksi(null);
  }

  function tutupKoreksi() {
    if (menyimpan) return;
    setTarget(null);
  }

  async function handleSimpanKoreksi() {
    if (!target || !aktif) return;
    const galat = validasiKoreksi(statusKoreksi, alasan);
    if (galat) {
      setGalatKoreksi(galat);
      return;
    }
    setMenyimpan(true);
    setGalatKoreksi(null);
    try {
      await simpanKoreksi(aktif, target.id, statusKoreksi, alasan);
      setTarget(null);
    } catch (err) {
      setGalatKoreksi(formatKoreksiError(err));
    } finally {
      setMenyimpan(false);
    }
  }

  async function handleHapusKoreksi() {
    if (!target || !aktif) return;
    setMenyimpan(true);
    setGalatKoreksi(null);
    try {
      await hapusKoreksi(aktif.id, target.id);
      setTarget(null);
    } catch (err) {
      setGalatKoreksi(formatKoreksiError(err));
    } finally {
      setMenyimpan(false);
    }
  }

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
        <FilterChips<Tab> options={tabs.map(key => ({ key, label: `${LABEL_REKAP[key]} (${semua.filter(r => r.status === key).length})` }))} selected={tab} onSelect={setTab} />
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
              {item.koreksi ? <Text style={styles.alasan}>Alasan: {item.koreksi.alasan}</Text> : null}
            </View>
            {item.waktu ? <Text style={styles.time}>{formatJamDetik(item.waktu)}</Text> : null}
            {bisaKoreksi && item.status !== 'izin' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Koreksi kehadiran ${item.nama}`}
                onPress={() => bukaKoreksi(item)}
                style={styles.koreksiBtn}
              >
                <Text style={styles.koreksiText}>Koreksi</Text>
              </Pressable>
            ) : null}
          </View>
        )}
      />

      <BottomSheet
        visible={!!target}
        title={target ? `Koreksi kehadiran ${toTitleCase(target.nama)}` : 'Koreksi kehadiran'}
        onClose={tutupKoreksi}
      >
        {target ? (
          <View style={styles.sheet}>
            <Text style={styles.helper}>
              Status saat ini: {LABEL_REKAP[target.status]}. Koreksi tidak mengubah catatan presensi
              asli maupun tagihan denda.
            </Text>
            <View style={styles.pilihanRow}>
              {(['hadir', 'tidak_hadir'] as const).map((key) => {
                const dipilih = statusKoreksi === key;
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: dipilih }}
                    disabled={menyimpan}
                    onPress={() => setStatusKoreksi(key)}
                    style={[styles.pilihan, dipilih && styles.pilihanAktif]}
                  >
                    <Text style={[styles.pilihanText, dipilih && styles.pilihanTextAktif]}>
                      {LABEL_KOREKSI[key]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.label}>Alasan koreksi</Text>
            <TextInput
              style={styles.input}
              value={alasan}
              onChangeText={setAlasan}
              placeholder="cth. GPS bermasalah, praktikan hadir di lab"
              placeholderTextColor={colors.textSecondary}
              maxLength={ALASAN_MAX}
              multiline
              editable={!menyimpan}
            />
            {galatKoreksi ? <Text style={styles.galat}>{galatKoreksi}</Text> : null}
            <Button
              label={menyimpan ? 'Menyimpan…' : 'Simpan Koreksi'}
              icon="checkmark-circle-outline"
              disabled={menyimpan}
              onPress={handleSimpanKoreksi}
            />
            {target.koreksi ? (
              <Button
                label="Batalkan Koreksi"
                variant="outline"
                icon="arrow-undo-outline"
                disabled={menyimpan}
                onPress={handleHapusKoreksi}
              />
            ) : null}
          </View>
        ) : null}
      </BottomSheet>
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
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  rowText: { flex: 1 },
  name: { ...typography.bodyBold, color: colors.textPrimary },
  nim: { ...typography.caption, color: colors.textSecondary },
  alasan: { ...typography.caption, color: colors.textSecondary, fontStyle: 'italic' },
  time: { ...typography.captionBold, color: colors.successText },
  koreksiBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  koreksiText: { ...typography.captionBold, color: colors.navy },
  sheet: { gap: spacing.md },
  helper: { ...typography.caption, color: colors.textSecondary },
  pilihanRow: { flexDirection: 'row', gap: spacing.sm },
  pilihan: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pilihanAktif: { backgroundColor: colors.navy, borderColor: colors.navy },
  pilihanText: { ...typography.bodyBold, color: colors.textPrimary },
  pilihanTextAktif: { color: colors.surface },
  label: { ...typography.captionBold, color: colors.textSecondary },
  input: {
    minHeight: 72,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    ...typography.body,
    color: colors.textPrimary,
    textAlignVertical: 'top',
  },
  galat: { ...typography.caption, color: colors.danger },
});
