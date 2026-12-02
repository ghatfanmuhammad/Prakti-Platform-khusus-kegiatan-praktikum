import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { AppHeader } from '../../components/AppHeader';
import { EmptyState } from '../../components/EmptyState';
import { FilterChips } from '../../components/FilterChips';
import { StatusBadge } from '../../components/StatusBadge';
import { useCurrentAsisten, usePrakti } from '../../context/PraktiContext';
import { PracticumLoading } from '../../features/data-praktikum/PracticumLoading';
import {
  LABEL_SENTIMEN,
  prediksiSentimen,
  type LabelSentimen,
} from '../../features/ulasan/sentimen';
import { useUlasanSesi } from '../../features/ulasan/useUlasan';
import type { ScreenProps } from '../../navigation/types';
import type { StatusTone } from '../../theme/status';
import { colors, radius, spacing, typography } from '../../theme';
import { formatTanggal } from '../../utils/date';
import { sesiMilikAsisten, urutkanSesi } from '../../utils/selectors';

type Props = ScreenProps<'Ulasan'>;
type Kategori = LabelSentimen | 'tidak_terbaca';
type Filter = 'semua' | Kategori;

const URUTAN: Kategori[] = ['positif', 'netral', 'negatif', 'tidak_terbaca'];

const TONE: Record<Kategori, StatusTone> = {
  positif: 'success',
  netral: 'neutral',
  negatif: 'danger',
  tidak_terbaca: 'neutral',
};

const WARNA_BAR: Record<Kategori, string> = {
  positif: colors.success,
  netral: colors.textSecondary,
  negatif: colors.danger,
  tidak_terbaca: colors.border,
};

/**
 * Ringkasan ulasan praktikum per sesi untuk Aslab pemilik Lab dan Asprak pengampu.
 * Sentimen dihitung di perangkat ini dengan model EDOM; nama praktikan tidak ditampilkan.
 */
export function UlasanScreen({ navigation }: Props) {
  const asisten = useCurrentAsisten();
  const { currentUser, sesi, practicum } = usePrakti();
  const [pilihan, setPilihan] = useState<string | undefined>();
  const [filter, setFilter] = useState<Filter>('semua');

  const milik = practicum ? sesi : sesiMilikAsisten(sesi, asisten?.id ?? '');
  // Ulasan hanya bisa ditulis setelah sesi ditutup; tampilkan yang terbaru lebih dulu.
  const ditutup = useMemo(() => [...urutkanSesi(milik.filter((s) => s.status === 'ditutup'))].reverse(), [milik]);
  const aktif = ditutup.find((s) => s.id === pilihan) ?? ditutup[0];
  const ulasan = useUlasanSesi(aktif, !!practicum);

  const baris = useMemo(
    () =>
      ulasan.data.map((u) => {
        const hasil = prediksiSentimen(u.komentar);
        return { ...u, kategori: (hasil.label ?? 'tidak_terbaca') as Kategori };
      }),
    [ulasan.data],
  );

  if (!asisten && currentUser?.role !== 'aslab') return null;

  const header = <AppHeader subtitle="Ulasan Praktikum" onBack={navigation.goBack} />;

  if (!practicum) {
    return (
      <View style={styles.root}>
        {header}
        <EmptyState icon="chatbubbles-outline" title="Belum tersedia di mode demo" description="Masuk dengan data praktikum untuk melihat ulasan." />
      </View>
    );
  }

  if (!aktif) {
    return (
      <View style={styles.root}>
        {header}
        <EmptyState
          icon="chatbubbles-outline"
          title="Belum ada sesi yang ditutup"
          description="Praktikan dapat menulis ulasan setelah sesi ditutup."
        />
      </View>
    );
  }

  if (ulasan.loading || ulasan.error) {
    return (
      <View style={styles.root}>
        {header}
        <PracticumLoading error={ulasan.error} onRetry={ulasan.retry} />
      </View>
    );
  }

  const jumlah = Object.fromEntries(URUTAN.map((k) => [k, baris.filter((b) => b.kategori === k).length])) as Record<Kategori, number>;
  const total = baris.length;
  const tampil = filter === 'semua' ? baris : baris.filter((b) => b.kategori === filter);

  return (
    <View style={styles.root}>
      {header}
      {ditutup.length > 1 ? (
        <FilterChips
          options={ditutup.map((s) => ({ key: s.id, label: `${s.praktikum} ${s.kelas} · ${formatTanggal(s.tanggal)}` }))}
          selected={aktif.id}
          onSelect={(id) => { setPilihan(id); setFilter('semua'); }}
        />
      ) : null}

      <View style={styles.summary}>
        <Text style={styles.summaryTitle}>
          {aktif.praktikum} · Kelas {aktif.kelas}
        </Text>
        <Text style={styles.meta}>{formatTanggal(aktif.tanggal)} · {total} ulasan</Text>
        {total > 0 ? (
          <View style={styles.bar} accessibilityLabel={URUTAN.map((k) => `${LABEL_SENTIMEN[k]} ${jumlah[k]}`).join(', ')}>
            {URUTAN.filter((k) => jumlah[k] > 0).map((k) => (
              <View key={k} style={[styles.barPart, { flex: jumlah[k], backgroundColor: WARNA_BAR[k] }]} />
            ))}
          </View>
        ) : null}
        <Text style={styles.catatan}>
          Sentimen adalah perkiraan otomatis dari model eksperimental (dilatih dari evaluasi dosen), bukan
          penilaian pasti. Baca isi ulasannya sebelum menarik kesimpulan.
        </Text>
      </View>

      <View style={styles.segment}>
        <FilterChips<Filter>
          options={[
            { key: 'semua', label: `Semua (${total})` },
            ...URUTAN.filter((k) => k !== 'tidak_terbaca' || jumlah[k] > 0).map((k) => ({ key: k, label: `${LABEL_SENTIMEN[k]} (${jumlah[k]})` })),
          ]}
          selected={filter}
          onSelect={setFilter}
        />
      </View>

      <FlatList
        data={tampil}
        keyExtractor={(b) => b.id}
        contentContainerStyle={styles.list}
        ItemSeparatorComponent={() => <View style={styles.gap} />}
        ListEmptyComponent={
          <EmptyState
            icon="chatbubble-ellipses-outline"
            title={total === 0 ? 'Belum ada ulasan' : 'Tidak ada ulasan di kategori ini'}
            description={total === 0 ? 'Ulasan muncul setelah praktikan menulisnya dari menu Riwayat.' : undefined}
          />
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <StatusBadge label={LABEL_SENTIMEN[item.kategori]} tone={TONE[item.kategori]} />
            <Text style={styles.komentar}>{item.komentar}</Text>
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
  summaryTitle: { ...typography.bodyBold, color: colors.textPrimary },
  meta: { ...typography.caption, color: colors.textSecondary },
  bar: { flexDirection: 'row', height: 10, borderRadius: radius.sm, overflow: 'hidden', gap: 2 },
  barPart: { height: '100%' },
  catatan: { ...typography.caption, color: colors.textSecondary, fontStyle: 'italic' },
  segment: { padding: spacing.lg },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, flexGrow: 1 },
  gap: { height: spacing.md },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
    alignItems: 'flex-start',
  },
  komentar: { ...typography.body, color: colors.textPrimary },
});
