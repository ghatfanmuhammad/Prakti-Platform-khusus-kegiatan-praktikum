import { getFirestore } from 'firebase-admin/firestore';
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { prosesIzinDisetujui, prosesPresensi } from './denda-service';
export { hitungKeterlambatan } from './denda-policy';

export const klasifikasiKehadiran = onDocumentCreated({ document: 'attendance/{attendanceId}', retry: true }, async event => {
  if (event.data) await prosesPresensi(getFirestore(), event.params.attendanceId);
});
export const bebaskanDendaIzin = onDocumentWritten({ document: 'izin/{izinId}', retry: true }, async event => {
  if (event.data?.after.data()?.status === 'Disetujui') await prosesIzinDisetujui(getFirestore(), event.params.izinId);
});
