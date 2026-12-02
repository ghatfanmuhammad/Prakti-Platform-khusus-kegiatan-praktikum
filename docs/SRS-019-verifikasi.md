# SRS-019 — revisi verifikasi staf

PR #17 sudah merged. Revisi ini dibuat dari origin/main b278e6d (termasuk PR #14, #16, #17, #18) sebagai PR lanjutan khusus 019. Marker konflik yang ter-commit pada main diselesaikan; kontrak Lab/penugasan Felicia dan otorisasi per kelas dipertahankan. Entry point tetap Expo Router; adapter navigator lama tidak membuat navigator kedua.

Aslab/Asprak harus memiliki token Auth `email_verified: true` dan whitelist `staf_terdaftar/{email lowercase}` dengan role yang sama. Field `email` whitelist opsional; bila ada harus sesuai ID. Whitelist Aslab hanya Admin; Aslab boleh menambah entri baru berperan Asprak (tidak bisa menimpa/menghapus/membaca). Role profil tidak dapat diubah sendiri. Push callable menggunakan verifikasi token dan whitelist yang sama; token push tetap privat.

Registrasi staf menyimpan draft lokal per UID, mengirim tautan verifikasi, lalu menunggu. Tombol **Saya sudah verifikasi · Lanjutkan** me-reload Auth dan memaksa refresh token sebelum membuat profil. Setelah restart/login, proses bisa dilanjutkan; bila draft tidak tersedia, isi ulang nama/kode/role pada formulir. Penolakan whitelist tidak menghapus akun atau draft. Praktikan tetap langsung membuat profil tanpa kewajiban verifikasi staf.

Migrasi Admin SDK tetap dry-run secara default dan idempoten. Tidak membuat akun Auth baru atau mengubah UID/data lama, tidak mengubah `emailVerified`. Koordinator tetap perlu meninjau whitelist, mapping pemilik/penugasan dan mengirim verifikasi email ke staf lama. Profil hasil migrasi tanpa kepemilikan email terverifikasi tidak mendapat akses staf.

Validasi aktual:
- Unit auth + push service: 13 lulus.
- Emulator Firestore srs019: 7 lulus, termasuk akun belum/selesai verifikasi, role salah, pencabutan whitelist, isolasi kelas, data privat, dry-run/apply ulang migrasi lokal dan penerima push akun migrasi.
- Typecheck aplikasi dan Functions: lulus.
- Lint dijalankan: 7 error + 3 warning pada pola refs/effect bawaan main (Toast, OpenSessionSheet, layar izin); akan dilaporkan ulang pada stack akhir. Tidak melonggarkan aturan lint.
- Pengiriman email nyata, tautan di perangkat dan push/GPS perangkat fisik belum diuji. Tidak ada deploy atau migrasi produksi.
