# Verifikasi Sprint 4 — Raihan

Base: origin/main b278e6d. PR #14 (3e78772), #16 (262afd5), #17 (b30d8b1), dan #18 sudah menjadi ancestor. PR #17 sudah merged sehingga revisi verifikasi dibuat sebagai PR #19, dengan tautan pada deskripsi #17. Seluruh perubahan berada pada branch fitur berurutan; tidak ada merge/deploy/migrasi produksi.

| SRS | PR / dependency | Tes terarah aktual | Sisa koordinasi |
|---|---|---|---|
| 019 | #19; base main | 13 unit auth/push, 7 Rules lulus | Whitelist, verifikasi kepemilikan email staf lama, mapping UID/pemilik/penugasan; pengiriman email nyata belum diuji |
| 024 | #20; base #19 | 20 unit rekap/practicum/izin, 3 Rules lulus | Penugasan pengampu dari Aslab; klasifikasi server disediakan #21 |
| 025 | #21; base #20 | 2 unit kebijakan, 5 emulator/Admin SDK service lulus; 6 assertion fixture Ghatfan + patch lokal lulus | Patch webhook pada branch Ghatfan belum diintegrasikan; status belum_dibayar vs istilah SRS belum_bayar perlu diseragamkan; konfirmasi WIB dan Lab lama memiliki kebijakan valid |
| 026 | #22; base #21 | 4 unit dashboard, 2 Rules lulus | Pembayaran masih menunggu branch Ghatfan; dashboard memakai kontraknya dan tidak mengimplementasikan pembayaran |

## Pemeriksaan wajib hasil gabungan

- App: Node 26.13.0, `node node_modules/typescript/bin/tsc --noEmit` — lulus.
- Functions: Node 22.23.4, `npm --prefix functions run typecheck` dan `npm --prefix functions run build` — lulus.
- `npm run lint` — lulus, 0 error/warning. Lint awal menemukan pola refs/effect bawaan main; diperbaiki pada bagian UI bersama stack akhir, bukan aturan lint yang dinonaktifkan.
- Node 26, `node --test --test-concurrency=2 tests/*.test.cjs` — 81/81 lulus, 0 skip.
- Java 21 + Node 22, `npx --yes firebase-tools@15.25.1 emulators:exec --only firestore --project demo-prakti-sprint4 'node --test --test-concurrency=2 tests/*.test.mjs'` — 32/32 lulus, 0 skip (Firestore emulator 1.22.0).
- `npx expo export --platform web --max-workers 2 --output-dir /tmp/prakti-sprint4-web` — lulus; bundling Expo Router, bukan pengujian visual/perangkat.
- Patch docs/integrasi-ghatfan-025.patch: `git apply --check` lulus pada salinan lokal functions/src/midtrans.ts b793ef4. Setelah patch hanya di fixture /tmp, 6 assertion memverifikasi waived tetap final untuk pending/failed/success, penolakan transaksi waived, serta status paid/failed biasa. Ini bukan uji webhook atau perubahan branch Ghatfan.

Suite gabungan pertama di emulator 1.19.8 menghasilkan 30/32: fixture pengampu lama kekurangan nama/kode/timestamp, dan stream collection dashboard mengalami RESOURCE_EXHAUSTED/framing gRPC. Fixture disesuaikan dengan kontrak Felicia tanpa mengubah Rules; file yang gagal diulang untuk diagnosis. Emulator 1.22.0 menjalankan seluruh suite dengan 32/32 lulus. [Dokumentasi emulator Firebase](https://firebase.google.com/docs/emulator-suite/connect_firestore) menjadi acuan runtime Java 21.

## Bukti perilaku dan batas pengujian

- Token Auth email_verified dan whitelist role diperiksa Rules dan callable push. Registrasi staf menunggu verifikasi, lalu membuat profil dengan UID yang sama. Praktikan tetap langsung mendaftar. Tes migrasi memakai Admin SDK + dry-run/apply ulang pada demo emulator, tanpa mengganti UID/data lama atau memalsukan verifikasi Auth.
- Semua empat kejadian push diuji lewat callable produksi yang dibangun, dengan transport Expo dimock: sesi dibuka, jadwal berubah, izin disetujui/ditolak; hanya peserta kelas atau pemilik izin menerima. Penolakan izin notifikasi unit-tested. Staf tidak bisa membaca token push ataupun koordinat mentah.
- QR/kode manual di dalam radius membuat attendance di emulator; di luar radius, sesi tertutup dan duplikat ditolak (suite regresi Sprint 3). Ini koordinat fixture, bukan pembuktian GPS fisik/anti-spoofing.
- Batas tepat waktu, +1ms, trigger konkuren/berulang, nominal tetap dan urutan izin/attendance diuji memakai service transaksi server produksi dengan Admin SDK emulator. Keputusan izin tidak membuat attendance. Trigger Eventarc tidak dijalankan di cloud.
- Perangkat Android/iOS, alur tautan email nyata/restart app pada perangkat, push/GPS fisik, Midtrans Sandbox/webhook E2E dan migrasi produksi belum dijalankan. Whitelist dan mapping migrasi harus ditinjau koordinator; belum ada migrasi produksi yang dilakukan.

## Dependensi impor Felicia yang belum tersambung

`ImporPraktikanScreen` dan `ImporAsprakScreen` pada main memanggil `ambilDaftarAkunPengguna()` yang melakukan listing seluruh `users`. Rules SRS-019 menolak listing profil global; Aslab hanya dapat lookup dokumen UID. Akibatnya pemilihan akun lewat kedua layar impor memerlukan resolver UID yang terotorisasi dari pekerjaan SRS-022/023. Rules tidak dilonggarkan dan tidak dibuat schema lookup baru dalam pekerjaan Raihan. Unit/rules SRS-024/025/026 memakai peserta/penugasan dengan UID yang diketahui di fixture lokal. Koordinasikan resolver dengan Felicia sebelum menguji integrasi impor end-to-end. Kontrak kelas/pengampu/participants dan dashboard read-only tetap diuji secara terpisah.

## File berubah per SRS

Daftar diambil dari commit masing-masing; file bersama dapat muncul di lebih dari satu SRS.

### SRS-019

```text
app.json
docs/SRS-019-verifikasi.md
firestore.rules
functions/src/dispatcher.ts
functions/src/index.ts
package-lock.json
package.json
scripts/migrate-srs019.cjs
src/context/PraktiContext.tsx
src/features/auth/IdentityPickerSheet.tsx
src/features/auth/roles.ts
src/features/auth/useAuthSession.ts
src/features/data-praktikum/DataPraktikumScreen.tsx
src/features/data-praktikum/hooks.ts
src/features/data-praktikum/models.ts
src/features/data-praktikum/repository.ts
src/navigation/AsistenNavigator.tsx
src/navigation/AslabNavigator.tsx
src/navigation/RoleScreen.tsx
src/navigation/RootNavigator.tsx
src/navigation/useAppNavigation.ts
src/screens/RoleSelectScreen.tsx
src/screens/asisten/AsistenHomeScreen.tsx
src/screens/aslab/AslabHomeScreen.tsx
src/screens/auth/AuthScreen.tsx
src/screens/shared/ProfileScreen.tsx
src/screens/shared/ScheduleScreen.tsx
src/services/authService.ts
src/types/index.ts
tests/auth-roles.test.cjs
tests/felicia-rules.test.mjs
tests/firestore-rules.test.mjs
tests/practicum.test.cjs
tests/push-service.test.cjs
tests/srs019-rules.test.mjs
```

### SRS-024

```text
docs/SRS-024.md
firestore.rules
functions/src/dispatcher.ts
src/features/asisten/AsistenSessionPanel.tsx
src/features/asisten/OpenSessionSheet.tsx
src/features/asisten/rekap.ts
src/features/asisten/useIzinSesi.ts
src/features/data-praktikum/DataPraktikumScreen.tsx
src/features/data-praktikum/hooks.ts
src/features/data-praktikum/repository.ts
src/screens/asisten/AsistenHomeScreen.tsx
src/screens/asisten/RecapScreen.tsx
src/screens/shared/ScheduleScreen.tsx
src/screens/shared/SessionDetailScreen.tsx
src/types/index.ts
tests/helpers/rules-fixture.mjs
tests/practicum.test.cjs
tests/rekap024.test.cjs
tests/srs024-rules.test.mjs
```

### SRS-025

```text
docs/SRS-025.md
docs/integrasi-ghatfan-025.patch
firebase.json
firestore.indexes.json
firestore.rules
functions/src/denda-policy.ts
functions/src/denda-service.ts
functions/src/denda.ts
functions/src/index.ts
src/components/ErrorState.tsx
src/components/LoadingState.tsx
src/components/StatusBadge.tsx
src/features/pembayaran/kontrak.ts
src/features/pembayaran/useDenda.ts
src/screens/praktikan/HistoryScreen.tsx
src/theme/colors.ts
src/theme/index.ts
src/theme/status.ts
tests/denda025.test.cjs
tests/srs025-rules.test.mjs
```

### SRS-026

```text
docs/SRS-026.md
docs/Sprint-4-Raihan-verifikasi.md
src/components/HasilAIBox.tsx
src/components/IzinStatusBadge.tsx
src/components/StatusPill.tsx
src/components/Toast.tsx
src/context/PraktiContext.tsx
src/features/auth/roles.ts
src/features/dashboard/ringkasan.ts
src/features/dashboard/useDashboard.ts
src/features/data-praktikum/PracticumLoading.tsx
src/features/data-praktikum/hooks.ts
src/features/data-praktikum/repository.ts
src/features/laboratorium/aktivitas.ts
src/navigation/RoleScreen.tsx
src/navigation/types.ts
src/navigation/useAppNavigation.ts
src/screens/RoleSelectScreen.tsx
src/screens/asisten/PemeriksaanIzinScreen.tsx
src/screens/aslab/AslabHomeScreen.tsx
src/screens/aslab/DashboardScreen.tsx
src/screens/praktikan/AjukanIzinScreen.tsx
src/screens/praktikan/StatusIzinScreen.tsx
tests/dashboard026.test.cjs
tests/firestore-rules.test.mjs
tests/srs026-rules.test.mjs
```
