# Integrasi Sprint 4 untuk review Yasmin

Base: origin/main **64a6511**, branch **integration/sprint4-denda-dashboard**. Fetch dan API GitHub diperiksa pada 2 Desember 2026. PR #19/#20 sudah masuk main; pembayaran #23 sudah masuk main. #24 hanya me-revert #20 pada branch verifikasi, #25 membatalkan revert tersebut, #26 kemudian masuk main. Branch verifikasi tidak di-merge sebagai sumber integrasi.

SRS-025 dibawa dari f051d70 sebagai 28029c4; SRS-026 dari 48be395 sebagai ef7f07c. Merge #22 (32f6280 pada branch 025) juga diperiksa. Resolusi konflik mempertahankan exports Functions pembayaran/notification, rute Tagihan/Riwayat Pembayaran, kontrak status serta perubahan SRS-024 milik main. Duplikasi exports tema dan ACL denda disatukan. Riwayat kehadiran menggunakan ulang hook tagihan Ghatfan.

## Perubahan integrasi

- Trigger server attendance menghasilkan klasifikasi dan satu denda/{attendanceId}; trigger izin menyimpan pembebasan yang tidak diaktifkan kembali oleh retry attendance. Nominal tagihan tetap. Status sama dengan pembayaran: belum_dibayar, pending, lunas, gagal, dibebaskan.
- **functions/src/midtrans.ts** menjaga dibebaskan tetap final untuk webhook pending/failed/success, termasuk order lama. Pembayaran tetap dicatat untuk audit, tanpa mengubah attendance. Guard ini dipasang pada backend nyata, bukan hanya fixture.
- **cariAkunImpor** callable memerlukan email Auth terverifikasi, profil Aslab, whitelist Aslab yang cocok dan classes.aslabUid milik pemanggil. Kepemilikan/whitelist dan pembacaan hasil berada dalam transaksi. Input hanya Lab, target role praktikan/asprak, dan 1–50 identifier tepat per panggilan; tidak menerima UID pemanggil dari payload, pencarian kosong atau prefix/global listing.
- Query server memakai equality identifier dengan limit 2; bila kedua identifier diberikan keduanya harus cocok dengan satu akun dan role yang diminta. Hasil ambigu/tidak cocok adalah null. Hanya uid, role, name, email, nimOrCode dikembalikan; field profil lain tidak keluar.
- Dua layar impor memakai lookup debounce untuk input/edit dan lookup batch sebelum validasi CSV. Klien membagi batch besar menjadi maksimal 50 identifier. Validasi lokal juga menolak pasangan identifier parsial/tidak konsisten. Fungsi listing users lama dihapus; Rules tetap menolak listing semua users.
- Transaksi penambahan participant/pengampu sebelumnya ditolak saat membaca dokumen yang belum ada. Rules kini memberi Aslab pemilik akses get **dokumen kosong** dengan ID membership kanonis pada Labnya. Tidak memberikan akses dokumen kosong lintas Lab/non-owner, dan tidak membuka listing profil.
- Dashboard menggunakan kelas/peserta, sesi dan tagihan terintegrasi; scope Lab pemilik, kalender WIB dan ringkasan status tetap dipertahankan.

Email pencarian memakai email canonical lowercase dan NIM/kode memakai nilai tersimpan yang tepat; tidak ada scanning profil atau migrasi schema baru. Akun legacy dengan email noncanonical perlu menggunakan NIM/kode atau dibersihkan dalam koordinasi migrasi terpisah.

## Hasil tes aktual

Pada hasil integrasi akhir:
- Typecheck aplikasi: `node node_modules/typescript/bin/tsc --noEmit` — lulus (Node 26.13.0).
- Typecheck dan build Functions: `npm --prefix functions run typecheck`, `npm --prefix functions run build` — lulus (Node 22.23.4).
- `npm run lint` — lulus, 0 error/warning.
- `node --test --test-concurrency=2 tests/*.test.cjs` — **105/105 lulus, 0 skip**.
- Java 21 + firebase-tools 15.25.1 / Firestore emulator 1.22.0: `npm exec --offline --yes --package=firebase-tools@15.25.1 -- firebase emulators:exec --only firestore --project demo-prakti-sprint4 'node --test --test-concurrency=2 tests/*.test.mjs'` — **35/35 lulus, 0 skip**.

Tes baru memakai Admin SDK/service produksi dan repository impor produksi di demo emulator: presensi terlambat → tagihan terbaca lewat query klien pemilik → pembuatan Snap → webhook bertanda tangan + respons Status API → tagihan lunas; alur kedua disetujui izinnya sebelum webhook lalu tetap dibebaskan setelah pending/settlement/expire/ulang. Attendance tidak berubah karena pembayaran. Ringkasan dashboard membaca denda aktual dari alur tersebut untuk nominal lunas/dibebaskan.

Tes impor memeriksa lookup dua identifier, target role, hasil minimum, hasil ambigu, batas batch, input kosong, spoof UID payload, role Praktikan/Asprak, email belum terverifikasi, whitelist dicabut, Lab asing, serta write participant/pengampu melalui repository setelah lookup. Listing users tetap ditolak. Tes klien memeriksa pembagian 101 identifier menjadi 50/50/1 dan deduplikasi hasil.

Pemeriksaan pertama menemukan fixture token callable/penugasan lama yang tidak mengikuti kontrak main dan preflight dokumen kosong yang ditolak. Fixture diperbaiki tanpa membuka listing; dua file yang gagal diulang 21/21 lulus, kemudian seluruh suite akhir 35/35 lulus. Instalasi lokal diselaraskan dengan package-lock main (expo-web-browser sudah ditambahkan tim), tanpa dependency baru pada manifest.

## Batas pengujian dan rollout

**Midtrans Sandbox E2E belum dijalankan:** MIDTRANS_SERVER_KEY tidak ada pada environment maupun file secret/config lokal. Adapter HTTP Midtrans pada tes integrasi dimock; signature dan handler webhook yang diuji adalah kode produksi. Tidak mengakses secret produksi. UI browser/native, GPS/push perangkat fisik dan delivery trigger Eventarc cloud belum diuji.

Tidak merge ke main, deploy, atau migrasi produksi. Sebelum rollout perlu review Yasmin, deployment Functions/Rules/index setelah persetujuan terpisah, serta uji Sandbox menggunakan credential Sandbox dan endpoint callback yang sesuai. Dokumen SRS-025/026 dan laporan Raihan sebelumnya adalah catatan historis PR; blocker lookup/guard pembayaran di sana diselesaikan oleh integrasi ini.
