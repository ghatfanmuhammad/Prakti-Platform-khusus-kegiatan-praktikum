import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, StyleSheet, Text, View } from 'react-native';

import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import type { IconName } from '../../components/icons';
import { useToast } from '../../components/Toast';
import { usePrakti } from '../../context/PraktiContext';
import { colors, spacing, typography } from '../../theme';
import type { Role } from '../../types';
import { useNotifikasi } from './NotifikasiContext';
import type { StatusPush } from './registrasiPush';

interface Tampilan {
  icon: IconName;
  warna: string;
  judul: string;
  pesan: string;
}

function ringkasanPeran(role?: Role): string {
  switch (role) {
    case 'aslab':
      return 'pengajuan pembayaran denda, tagihan baru, izin, dan pembukaan sesi di Lab milikmu';
    case 'asprak':
      return 'pengajuan izin baru, presensi masuk, dan perubahan jadwal di kelasmu';
    default:
      return 'sesi dibuka, perubahan jadwal, keputusan izin, atau tagihan';
  }
}

function tampilan(status: StatusPush, role?: Role): Tampilan {
  const cakupan = ringkasanPeran(role);
  switch (status.kind) {
    case 'memeriksa':
      return { icon: 'notifications-outline', warna: colors.textSecondary, judul: 'Memeriksa notifikasi…', pesan: 'Menyiapkan perangkat untuk menampilkan pemberitahuan.' };
    case 'aktif':
      return {
        icon: 'notifications',
        warna: colors.successText,
        judul: 'Notifikasi aktif',
        pesan: `Kamu diberi tahu saat ada ${cakupan}, selama PRAKTI terbuka atau berjalan di latar belakang.`,
      };
    case 'izin_ditolak':
      return {
        icon: 'notifications-off-outline',
        warna: colors.danger,
        judul: 'Izin notifikasi ditolak',
        pesan: status.bisaDimintaLagi
          ? `Kamu tidak akan menerima pemberitahuan ${cakupan}.`
          : `Aktifkan notifikasi PRAKTI di Pengaturan perangkat agar tidak ketinggalan ${cakupan}.`,
      };
    case 'tidak_didukung':
      return { icon: 'notifications-off-outline', warna: colors.textSecondary, judul: 'Notifikasi tidak tersedia', pesan: status.pesan };
    case 'gagal':
      return { icon: 'alert-circle-outline', warna: colors.danger, judul: 'Notifikasi belum siap', pesan: status.pesan };
  }
}

/**
 * [SRS-018] Menampilkan status notifikasi aplikasi.
 * @param hanyaMasalah true untuk menyembunyikan kartu saat notifikasi aktif/sedang diperiksa (dipakai di Beranda).
 */
export function StatusNotifikasiCard({ hanyaMasalah = false }: { hanyaMasalah?: boolean }) {
  const { currentUser } = usePrakti();
  const { status, daftarUlang, tesNotifikasi } = useNotifikasi();
  const toast = useToast();
  const [menguji, setMenguji] = useState(false);

  if (!status) return null;
  if (hanyaMasalah && (status.kind === 'aktif' || status.kind === 'memeriksa' || status.kind === 'tidak_didukung')) {
    return null;
  }
  const t = tampilan(status, currentUser?.role);

  async function ujiNotifikasi() {
    if (menguji) return;
    setMenguji(true);
    try {
      const galat = await tesNotifikasi();
      if (galat) {
        Alert.alert('Notifikasi gagal ditampilkan', `${galat}\n\nPastikan notifikasi PRAKTI/Expo diizinkan di Pengaturan HP.`);
      } else {
        toast.show('Notifikasi uji coba dikirim ke perangkat.', 'success');
      }
    } finally {
      setMenguji(false);
    }
  }

  return (
    <Card>
      <View style={styles.row}>
        {status.kind === 'memeriksa' ? (
          <ActivityIndicator size="small" color={colors.navy} />
        ) : (
          <Ionicons name={t.icon} size={22} color={t.warna} />
        )}
        <View style={styles.text}>
          <Text style={[styles.title, { color: t.warna }]}>{t.judul}</Text>
          <Text style={styles.body}>{t.pesan}</Text>
        </View>
      </View>
      {status.kind === 'izin_ditolak' ? (
        <Button
          label={status.bisaDimintaLagi ? 'Izinkan Notifikasi' : 'Buka Pengaturan'}
          variant="outline"
          icon="settings-outline"
          onPress={status.bisaDimintaLagi ? daftarUlang : () => void Linking.openSettings()}
          style={styles.button}
        />
      ) : status.kind === 'gagal' ? (
        <Button label="Coba Lagi" variant="outline" icon="refresh-outline" onPress={daftarUlang} style={styles.button} />
      ) : status.kind === 'aktif' && !hanyaMasalah ? (
        <Button
          label={menguji ? 'Mengirim...' : 'Kirim Notifikasi Uji Coba'}
          variant="outline"
          icon="notifications-outline"
          disabled={menguji}
          onPress={() => void ujiNotifikasi()}
          style={styles.button}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  text: { flex: 1, gap: spacing.xs },
  title: { ...typography.bodyBold },
  body: { ...typography.caption, color: colors.textSecondary },
  button: { marginTop: spacing.md },
});
