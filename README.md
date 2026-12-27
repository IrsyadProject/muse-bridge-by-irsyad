# Muse Bridge By Irsyad

Asisten coding mandiri untuk VS Code yang menggunakan akun personal [Muse.ai](https://muse.ai/), melalui Chrome atau Edge. Dikembangkan oleh **Irsyad** · [irsyadproject.my.id](https://irsyadproject.my.id).

**Versi source: 0.4.5** · Standalone · MIT

[Unduh VSIX yang telah dipublikasikan](https://github.com/IrsyadProject/muse-bridge-by-irsyad/releases/latest) · [Riwayat perubahan](CHANGELOG.md) · [Laporkan masalah](https://github.com/IrsyadProject/muse-bridge-by-irsyad/issues)

Project independen ini bukan Muse Code dan tidak menggunakan Meta Model API. Tidak perlu memasang Muse-Chat-MCP, menjalankan server bridge, membuat API key, memasang Node.js terpisah, atau menjalankan `npm install` untuk menggunakan VSIX. Runtime ekstensi disediakan VS Code. Chrome, Edge, atau Chromium desktop harus sudah terpasang.

## Fitur

- **Ask:** bertanya tentang kode dengan respons streaming.
- **Plan:** membuat rencana pengembangan fitur tanpa mengedit file secara langsung.
- **Agent:** bekerja secara iteratif dengan tool pencarian, pembacaan, pembuatan, dan pengeditan file, serta eksekusi perintah terminal dengan persetujuan. Batas default 12 langkah per tugas (dapat diatur 1–40). Menggunakan protokol tindakan JSON, bukan function calling API native.
- **Autocomplete:** saran kode inline yang dapat diaktifkan dari menu pengaturan; tekan Tab untuk menerima saran.
- **Manajemen koneksi:** deteksi browser otomatis, profil browser terpisah, dan sambung ulang sesi.
- **Antarmuka ringkas:** sidebar mengikuti tema VS Code, indikator koneksi, format Markdown yang aman selama dan setelah streaming, heading, daftar, tabel, tautan, kutipan, blok kode berwarna, dan tombol Copy.
- **Perintah terminal:** berjalan di shell sistem operasi dalam root workspace; hasil ditampilkan pada Output Channel Muse Bridge. Batas waktu 120 detik per perintah; tidak mendukung stdin interaktif.

## Apa yang baru di v0.4.5

- Deteksi bahasa otomatis untuk blok kode yang dikirim Muse dengan label generik seperti `text`.
- Pewarnaan kode PHP pada template HTML dan ekspresi PHP di dalam JavaScript, dengan label bahasa yang lebih tepat.
- Warna token untuk fungsi, variabel, string, atribut, operator, komentar, serta delimiter PHP, dengan palet terang dan gelap.
- Semua peningkatan Markdown dan streaming pada v0.4.4 tetap dipertahankan.

Lihat riwayat perubahan lengkap di [CHANGELOG.md](CHANGELOG.md).

## Instalasi

Unduh file `.vsix` dari bagian **Assets** pada [GitHub Releases](https://github.com/IrsyadProject/muse-bridge-by-irsyad/releases). Versi source pada branch `main` dapat lebih baru daripada release yang tersedia. Jika v0.4.5 belum dipublikasikan, gunakan paket v0.4.5 yang disediakan pengembang atau bangun dari source.


### Prasyarat

- Visual Studio Code 1.95 atau lebih baru.
- Google Chrome, Microsoft Edge, atau Chromium.
- Akun personal Muse.ai aktif yang dapat membuka antarmuka chat.
- Satu folder project lokal tepercaya.

### Langkah penggunaan

1. Instal paket VSIX melalui menu **Extensions → … → Install from VSIX...** atau gunakan perintah:

   ```powershell
   code --install-extension muse-bridge-by-irsyad-0.4.5.vsix
   ```

2. Jika sebelumnya menggunakan ekstensi dengan ID `zerotech-local.zerotech-muse-bridge`, nonaktifkan atau hapus versi tersebut. Identitas ekstensi saat ini adalah `irsyadproject-my-id.muse-bridge-by-irsyad`. ID publisher tidak dapat mengandung titik; domain yang ditampilkan tetap irsyadproject.my.id. Identitas baru menyimpan profil dan pengaturan terpisah sehingga pengguna versi lama mungkin harus login kembali.
3. Buka folder project yang tepercaya di VS Code. Klik ikon Muse Bridge pada Activity Bar.
4. Klik **Login Muse.ai**. Chrome atau Edge membuka situs Muse.ai dengan profil browser khusus.
5. Login langsung di situs resmi Muse.ai pada browser tersebut. Selesaikan verifikasi akun secara manual jika diminta. Buka chat Muse, kembali ke VS Code, dan tunggu indikator koneksi siap. Klik ↻ jika perlu.
6. Coba mode Ask terlebih dahulu. Pilih Plan atau Agent untuk tugas yang lebih kompleks, atau aktifkan Inline autocomplete dari menu ikon roda gigi.
7. Jangan tutup browser yang dikelola ekstensi selama menggunakan Muse. Untuk memutus koneksi, pilih **Disconnect session** di pengaturan. Profil browser tersimpan sehingga sesi login dapat digunakan kembali selama masih berlaku.

Jika Chrome atau Edge tidak terdeteksi, pilih **Choose browser** dan arahkan ke executable browser terpasang. Profil browser khusus berbeda dari profil browser biasa; jangan pernah memberikan password, cookie, atau token kepada ekstensi. Untuk logout, gunakan pengaturan akun di situs resmi Muse.ai.

## Penggunaan singkat

| Mode | Kegunaan |
| --- | --- |
| Ask | Tanya kode atau minta penjelasan. |
| Plan | Susun rencana implementasi tanpa perubahan file langsung. |
| Agent | Jalankan langkah iteratif, baca file yang memenuhi syarat, ajukan perubahan, dan minta izin menjalankan terminal. |
| Inline autocomplete | Saran potongan kode saat mengetik; aktifkan melalui pengaturan. |

Centang **Active file** atau gunakan tombol lampiran untuk memberikan konteks file. Ask dan Plan mengirim konteks file menggunakan Markdown code block dengan path relatif. Agent tetap menggunakan JSON untuk aksi dan hasil tool terstruktur, sedangkan isi file ditampilkan sebagai Markdown. Respons chat dirender selama streaming. Tombol **Copy** menyalin kode asli dan **Copy response** menyalin respons Markdown.

### Jika blok kode belum berwarna

Ekstensi mencoba membaca label bahasa dari DOM/toolbar Muse, kemudian mendeteksi bahasa berdasarkan isi kode jika labelnya generik. PHP, HTML, JavaScript, TypeScript, Python, SQL, JSON, dan beberapa bahasa lain memiliki dukungan pewarnaan leksikal. Deteksi ini bersifat heuristik; kode ambigu atau teks biasa dapat tetap polos. Gunakan prompt seperti “Tampilkan contoh kode dalam Markdown code fence dengan label php” jika perlu.

## Penggunaan dan persetujuan

Menekan **Send** mengirim prompt dan konteks file yang dipilih ke Muse.ai tanpa dialog persetujuan tambahan. Konteks file aktif tidak dipilih secara default; centang Active file atau tambahkan lampiran jika diperlukan.

Menekan **Run agent** memberi akses membaca file workspace yang memenuhi syarat untuk tugas tersebut. Secara default perubahan file perlu ditinjau; pengguna dapat memilih **Allow automatic file edits for this task** untuk satu tugas. File yang sudah ada perlu dibaca dahulu dan diverifikasi belum berubah. Setiap perintah shell tetap membutuhkan persetujuan tersendiri, termasuk persetujuan terpisah jika hasil shell akan dikirim ke Muse. Jangan menyetujui perintah yang tidak dipahami.

Tombol Stop menghentikan permintaan lokal atau loop agent dan mencoba menghentikan proses shell yang sedang berjalan. Tombol ini tidak menjamin penghentian generasi di website Muse.ai atau mengembalikan perubahan file. Setelah interupsi, periksa browser dan status koneksi. Ekstensi tidak mengirim ulang pesan tanpa pemeriksaan.

## Arsitektur

Ekstensi menggunakan Chrome DevTools Protocol (CDP) melalui pipe yang diwariskan langsung dari proses browser, dengan pesan berakhiran NUL. Tidak ada server HTTP bridge maupun port debugging terbuka. Tidak ada API privat, pembacaan cookie/token autentikasi, atau penonaktifan sandbox browser.

Pembacaan DOM dan otomasi composer dibatasi pada origin Muse.ai. Login dan persetujuan yang diminta oleh website tetap ditangani secara manual. Profil browser tersimpan pada global storage ekstensi di komputer pengguna dan dapat berisi sesi login, jadi jangan membagikan folder profil itu. Satu profil terkelola digunakan oleh satu jendela VS Code yang sedang berjalan.

Selector elemen chat yang terlihat merujuk dokumentasi project komunitas [Muse-Chat-MCP](https://github.com/duclm1x1/Muse-Chat-MCP). Controller browser pipe dan logika ekstensi dibuat secara independen; tidak ada kode atau dependensi pihak ketiga yang dibundel. Perhatikan ketentuan penggunaan dan batas akun Muse.ai. Perubahan antarmuka website dapat memengaruhi kompatibilitas selector.

## Pengaturan

| Pengaturan | Default | Keterangan |
| --- | --- | --- |
| `irsyadMuse.browserExecutable` | Otomatis | Path executable Chrome atau Edge. |
| `irsyadMuse.timeoutSeconds` | 300 | Batas waktu permintaan dalam detik. |
| `irsyadMuse.contextLimit` | 60000 | Batas karakter konteks. |
| `irsyadMuse.maxAgentSteps` | 12 | Jumlah maksimum aksi agent. |
| `irsyadMuse.autocompleteEnabled` | false | Aktifkan saran inline secara sukarela. |

## Privasi dan batasan

- Hanya mendukung workspace lokal tepercaya dengan satu root folder.
- Filter path membatasi sejumlah file yang tampak sensitif, symlink, file biner, file belum disimpan, serta folder hasil build. Filter bukan pemindai rahasia yang menyeluruh. Jangan mengirim kode atau rahasia yang tidak boleh dibagikan ke Muse.ai.
- Perintah terminal yang disetujui tidak berjalan di sandbox khusus. Aksesnya mengikuti hak pengguna sistem operasi; tinjau perintah sebelum menyetujui.
- Agent tidak memiliki tool penghapusan file. Pencarian dan konteks dibatasi. Cadangkan atau commit project sebelum mengaktifkan auto-edit.
- Pengiriman saran autocomplete dapat menggunakan kuota akun dan bercampur dengan percakapan Muse. Permintaan tidak berjalan paralel dengan chat atau Agent. Saran mungkin lebih lambat daripada API autocomplete native.
- Keberadaan composer tidak membuktikan sesi autentikasi valid. Tidak ada jaminan pemakaian tanpa batas atau tingkat performa setara Codex.
- Project ini independen dan tidak berafiliasi dengan Meta atau Muse.ai.

## Pengembangan dan pengujian

Node.js diperlukan untuk pengembangan dan pengujian, bukan untuk instalasi VSIX pengguna. Buka source di VS Code lalu tekan F5 untuk menjalankan Extension Development Host.

```bash
npm test
```

Pengujian mencakup framing CDP, respons DOM yang disimulasikan, proteksi draft, persetujuan, pencocokan prompt, siklus agent, validasi path, tampilan Markdown saat streaming, deteksi bahasa dan token warna, pemulihan label bahasa dari DOM, kebijakan pengiriman tanpa dialog, dan eksekusi shell yang aman untuk pengujian. Pada v0.4.5, **44 tes lulus, 0 gagal, 1 dilewati** (fixture Chromium opsional).

Untuk mencoba fixture browser lokal dengan Chromium yang benar-benar terpasang:

```bash
MUSE_BROWSER_TEST=1 npm test
```

Pada PowerShell gunakan:

```powershell
$env:MUSE_BROWSER_TEST="1"
npm test
Remove-Item Env:MUSE_BROWSER_TEST
```

Tes fixture browser dilewati secara default. Lingkungan build sebelumnya hanya memiliki launcher Chromium tanpa binary browser, sehingga pengujian browser nyata belum berhasil dilakukan. Pengujian end-to-end dengan akun Muse.ai terautentikasi serta tampilan nyata VS Code masih diperlukan.

Untuk membangun VSIX dari source:

```bash
npx @vscode/vsce package --allow-missing-repository
```

## Lisensi

[MIT](LICENSE).
