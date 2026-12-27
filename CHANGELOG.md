# Changelog

Riwayat perubahan Muse Bridge By Irsyad. Nomor versi berikut merujuk pada versi source/paket ekstensi, dan tidak selalu berarti tag telah dipublikasikan sebagai GitHub Release. Cek [GitHub Releases](https://github.com/IrsyadProject/muse-bridge-by-irsyad/releases) untuk aset VSIX publik.

## [0.4.5]

- Memulihkan label bahasa dari atribut DOM atau toolbar kode Muse. Bila label kosong atau generik (`text`), deteksi otomatis berdasarkan isi kode.
- Mendukung pewarnaan PHP di dalam template HTML dan interpolasi PHP dalam JavaScript; label blok berubah mengikuti bahasa yang terdeteksi.
- Memperluas token warna untuk fungsi, variabel, atribut HTML, delimiter PHP, operator, literal, dan komentar dengan palet tema terang/gelap yang berbeda.
- Teks biasa tetap polos, kode yang disalin tetap asli, dan ekstraksi JSON Agent tidak berubah. Deteksi bahasa serta pewarnaan leksikal bersifat heuristik, bukan parser penuh.

## [0.4.4]

- Respons Ask dan Plan mempertahankan struktur semantik dari DOM Muse: paragraf, heading, penekanan, daftar, tabel, kutipan, link HTTP(S), dan blok kode.
- Markdown dirender selama streaming, bukan hanya setelah selesai. Blok kode menampilkan label bahasa, pewarnaan leksikal sederhana, dan tombol Copy; respons lengkap dapat disalin sebagai Markdown.
- Tipografi, jarak antarparagraf, daftar bersarang, dan tabel mengikuti tema VS Code serta dapat dibaca di sidebar sempit.
- Respons ditampilkan melalui elemen DOM aman, bukan HTML mentah. Protokol JSON Agent dan teks autocomplete tidak diubah.
- Format bergantung pada struktur DOM yang tersedia di Muse; pengujian akun live tetap diperlukan.

## [0.4.3]

- Konteks **Active file** dan lampiran dalam mode Ask dan Plan dikirim sebagai Markdown code block terpisah per file, dengan path relatif dan penanda bahasa otomatis.
- Isi file awal dan hasil tool baca file pada Agent juga menggunakan Markdown code block; metadata tool, daftar aksi, hasil non-file, serta respons aksi tetap JSON.
- Autocomplete menggunakan blok kode untuk prefix dan suffix.
- Isi sumber tidak di-escape sebagai string JSON. Pagar Markdown menyesuaikan panjang karakter backtick/tilde di dalam file untuk mencegah blok kode tertutup terlalu awal.
- Konteks tetap diperlakukan sebagai data tidak tepercaya, dan batas permintaan tetap diterapkan. Tidak ada perubahan pada cakupan akses workspace, persetujuan terminal, maupun izin edit.

## [0.4.2]

- Deteksi akhir respons menggunakan kesiapan composer, indikator Stop aktif, dan periode stabil respons; mengabaikan atribut composer `aria-busy` yang tertinggal saat kontrol Send telah kembali.
- Pemeriksaan koneksi setelah chat tidak lagi menahan penyelesaian permintaan.
- Kolom input bisa digunakan untuk menyiapkan pesan berikutnya saat streaming, tetapi pengiriman tetap satu per satu.
- Sinkronisasi status tombol saat sidebar dibuka kembali.

## [0.4.1]

- Deskripsi ekstensi dan README dalam Bahasa Indonesia.
- Menyatukan branding Muse Bridge By Irsyad dengan irsyadproject.my.id dan identitas publisher yang valid.

## [0.4.0]

- Antarmuka sidebar lebih ringkas dengan branding Irsyad Project, indikator koneksi, dan pengaturan browser.
- Menggunakan tombol Send/Run agent sebagai persetujuan pengiriman konteks yang dipilih, tanpa dialog konfirmasi tambahan untuk chat biasa.
- Persetujuan terminal dan tindakan yang diminta langsung oleh website tetap dipertahankan.

## [0.3.0]

- Integrasi mandiri melalui browser terkelola dan CDP pipe, tanpa menjalankan Muse-Chat-MCP secara manual.
- Profil browser khusus untuk login akun Muse.ai, deteksi browser, dan sambung ulang sesi.

## [0.2.0]

- Streaming respons, mode Agent iteratif, eksekusi terminal dengan persetujuan, dan saran kode inline.

## [0.1.1]

- Penamaan Muse Bridge By Irsyad dan branding website irsyadproject.my.id.

## [0.1.0]

- Versi awal project ekstensi Muse Bridge untuk VS Code.
