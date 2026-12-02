/**
 * [SRS-025] Klasifikasi keterlambatan yang dijalankan di aplikasi (tanpa Cloud Functions).
 * Rumusnya sama dengan functions/src/denda-policy.ts dan dihitung ulang oleh Security Rules
 * dari waktu server (`waktuHadir`), sehingga nilai dari aplikasi tidak bisa dipalsukan.
 * Modul ini murni (tanpa Firebase) agar mudah diuji.
 */

export interface HasilKeterlambatan {
  statusWaktu: 'tepat_waktu' | 'terlambat';
  menitTerlambat: number;
}

/** Tanggal/jam sesi kampus memakai WIB (UTC+07:00), bukan zona waktu perangkat. */
export function mulaiSesiMs(tanggal: string, mulai: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(mulai)) throw new Error('Tanggal/jam sesi tidak valid.');
  const result = Date.parse(`${tanggal}T${mulai}:00+07:00`);
  if (!Number.isFinite(result) || new Date(result + 7 * 3600000).toISOString().slice(0, 10) !== tanggal) throw new Error('Tanggal sesi tidak valid.');
  return result;
}

export function hitungKeterlambatan(waktuHadirMs: number, mulaiMs: number, toleransiMenit: number): HasilKeterlambatan {
  if (!Number.isFinite(waktuHadirMs) || !Number.isFinite(mulaiMs) || !Number.isInteger(toleransiMenit) || toleransiMenit < 0 || toleransiMenit > 120)
    throw new Error('Waktu server atau toleransi Lab tidak valid.');
  const lewat = waktuHadirMs - (mulaiMs + toleransiMenit * 60000);
  return lewat <= 0 ? { statusWaktu: 'tepat_waktu', menitTerlambat: 0 }
    : { statusWaktu: 'terlambat', menitTerlambat: Math.ceil(lewat / 60000) };
}

export function pecahAttendanceId(id: string) {
  const parts = id.split('~');
  if (parts.length !== 3 || parts.some((p) => !/^[A-Za-z0-9_-]{1,128}$/.test(p))) throw new Error('ID presensi tidak valid.');
  return { classId: parts[0], sessionId: parts[1], praktikanId: parts[2] };
}

/** Nominal denda Lab yang sah (rupiah, bilangan bulat positif). */
export function nominalDendaValid(nominal: unknown): nominal is number {
  return typeof nominal === 'number' && Number.isInteger(nominal) && nominal > 0;
}

/** Lab tanpa toleransi yang diatur memakai 0 menit (sama dengan Security Rules). */
export function toleransiLab(toleransi: unknown): number {
  return toleransi === undefined || toleransi === null ? 0 : (toleransi as number);
}

/** ID order pembayaran manual: `${dendaId}~${epochMs}` (dicek juga oleh Security Rules). */
export function buatOrderId(dendaId: string, sekarangMs: number): string {
  return `${dendaId}~${Math.floor(sekarangMs)}`;
}
