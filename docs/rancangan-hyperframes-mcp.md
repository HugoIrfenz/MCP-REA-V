# Rancangan awal HyperFrames + MCP

Dokumen ini menyimpan rancangan awal. Baca [README implementasi](../README.md) untuk tool dan perintah aktual.

## Mulai dari proyek meong

Kita sudah bikin tiga video dengan HyperFrames. Untuk percobaan ini, ambil versi monokrom. Video itu berdurasi 21 detik, 1280 × 720, 30 fps, empat adegan, dan punya bunyi kecil saat gelas jatuh serta saat goresan muncul. Aku membangun ulang gaya visualnya setelah menonton referensi. Ikon meong dibuat di CSS, animasinya di GSAP, dan HyperFrames merender MP4. Alur yang sama bisa diulang tanpa fitur resmi **Reverse Any Video**.

- [Base prompt siap pakai](base-prompt-hyperframes.md)
- [Proyek HyperFrames meong monokrom](../examples/meong-monokrom/README.md)
- [Referensi gaya dari UrbanBlueprints](https://vt.tiktok.com/ZSGYLEVgs/)

Simpan dokumen ini, base prompt, ZIP, dan MP4 di laptop rumah. Kamu bisa membuka chat baru di folder proyek dan pakai paragraf **Mulai lagi di chat baru** di bawah.

## Setup HyperFrames di laptop rumah

1. Pasang Node.js **22.19 atau lebih baru** dan FFmpeg yang menyertakan `ffprobe`. Versi Node yang kupakai untuk render proyek contoh adalah **22.24.0**. Buka terminal baru sesudah instalasi. [Node.js](https://nodejs.org/en/download) · [Unduhan FFmpeg](https://ffmpeg.org/download.html)
2. Ekstrak ZIP. Buka terminal di folder `meong-monokrom`, di tempat `index.html` berada.
3. Jalankan perintah berikut satu per satu. `browser ensure` menyiapkan browser yang dipakai untuk render. Versi HyperFrames dipatok ke versi proyek contoh. [HyperFrames Quickstart](https://hyperframes.heygen.com/quickstart) · [Referensi CLI](https://hyperframes.heygen.com/packages/cli)

```sh
node --version
ffmpeg -version
ffprobe -version
npx --yes hyperframes@0.10.33 browser ensure
npx --yes hyperframes@0.10.33 doctor
npx --yes hyperframes@0.10.33 lint .
npx --yes hyperframes@0.10.33 preview .
```

Buka alamat lokal yang muncul di terminal. Untuk membuat MP4, pakai terminal lain di folder yang sama atau hentikan preview dulu.

```sh
npx --yes hyperframes@0.10.33 render . --output meong-rumah.mp4
```

Tes edit pertama. Di `compositions/hook.html`, cari tween `.cross-mark` dan ubah waktu `3.08` menjadi `3.35`. Putar dari awal dan lihat bagaimana jeda antara tulisan **NAKAL?** dan tanda silang berubah. Untuk membuka proyek kosong, jalankan perintah ini dari folder induk. [Komposisi HyperFrames](https://hyperframes.heygen.com/concepts/compositions)

```sh
npx --yes hyperframes@0.10.33 init eksperimen-meong --example blank --resolution landscape --non-interactive --skip-skills
```

Kalau FFmpeg atau `ffprobe` terpasang tetapi `doctor` belum menemukannya, cek apakah terminal bisa menjalankan kedua perintah versi di atas. HyperFrames juga mendukung `HYPERFRAMES_FFMPEG_PATH` dan `HYPERFRAMES_FFPROBE_PATH` untuk menunjuk ke file executable. Kalau startup render macet, jalankan `browser ensure` dan cek browser yang dilaporkan dengan `browser path`. [Referensi CLI HyperFrames](https://hyperframes.heygen.com/packages/cli)

## Coba bedah video lewat terminal dulu

Buat folder `references/` di folder kerja dan simpan MP4 meong monokrom sebagai `references/meong-monokrom.mp4`. Memakai MP4 buatan kita membuat latihan ini bisa diulang di setiap laptop.

```sh
npx --yes hyperframes@0.10.33 measure probe references/meong-monokrom.mp4
npx --yes hyperframes@0.10.33 measure cuts references/meong-monokrom.mp4
npx --yes hyperframes@0.10.33 measure frames references/meong-monokrom.mp4 --every 2 --width 360 --output analysis/meong/frames
```

`probe` membaca ukuran, fps, durasi, dan audio. `cuts` memberi kandidat potongan. `frames` membuat lembar cuplikan untuk dilihat. Untuk menyelidiki satu pergantian visual, ganti `--every 2` dengan `--at 2.7,2.9,3.1,3.4`. Bandingkan hasilnya dengan timeline di `index.html`. Animasi di dalam adegan dan perubahan judul perlu dibaca lewat cuplikan serta playback. [Dokumentasi `measure`](https://hyperframes.heygen.com/packages/cli#measure)

Pada MP4 meong, `probe` membaca 1280 × 720, 30 fps, dan 21 detik. `cuts` menandai detik **4,0** dan **14,6**. Perpindahan pada detik **9,3** ada di `index.html` dan bisa dilihat dengan cuplikan sebelum dan sesudahnya. Simpan kedua jenis bukti supaya hasil detektor ikut membantu review.

## Rancangan MCP lokal

**Alur yang mau kita otomatisasi**

MP4 lokal → metadata, kandidat cut, dan cuplikan bertimestamp → catatan visual dan audio → proyek HyperFrames dengan topik dan aset kita → preview → MP4.

Pakai **Node.js + TypeScript** dan SDK MCP resmi `@modelcontextprotocol/server` v2. Satu proses lokal via **stdio** akan melayani Codex, Claude Code, dan Gemini CLI lewat kontrak tool yang sama. FFmpeg/ffprobe dan HyperFrames menangani pekerjaan video. Agen membaca bukti dan menulis HTML/CSS/GSAP. Ini meniru alur kerja kita saat membuat versi meong. Pemisahan objek otomatis dari rekaman, rekonstruksi efek presisi per frame, dan transkripsi bisa dievaluasi setelah alur dasar berfungsi. [SDK MCP TypeScript](https://github.com/modelcontextprotocol/typescript-sdk) · [Panduan membangun server](https://modelcontextprotocol.io/docs/develop/build-server)

Untuk lintas klien, gunakan `serveStdio` dari `@modelcontextprotocol/server/stdio` dengan dukungan bawaan untuk handshake lama dan baru. Uji daftar tool dan hasil panggilannya untuk kedua jenis handshake. Pakai skema input sederhana dan respons teks ringkas sebagai jalur yang sama untuk semua klien. Lampirkan gambar jika formatnya didukung. Rancangan ini tidak bergantung pada dukungan slash command atau kemampuan menerima gambar dari MCP. [Kompatibilitas stdio SDK v2](https://ts.sdk.modelcontextprotocol.io/v2/serving/stdio)

### Kontrak tool yang diusulkan

| Tool | Input contoh | Hasil |
| --- | --- | --- |
| `inspect_reference` | `path: "references/meong-monokrom.mp4"`, `sample_seconds: 2` | `run_id`, metadata video, kandidat cut, ringkasan audio, dan path lembar cuplikan. Bisa menyertakan satu lembar kecil sebagai gambar jika klien mendukungnya. |
| `create_project` | `name: "meong-kardus"`, `template: "meong-monokrom"` | Salinan templat yang bisa diedit di `projects/meong-kardus/`. Agen bisa mulai dari file yang sudah terbukti bisa dirender. |
| `check_project` | `project: "meong-kardus"` | Ringkasan lint dan pemeriksaan browser, dengan lokasi laporan lengkap. |
| `start_render` | `project: "meong-kardus"` | `render_id` segera. Tugas render berjalan di sesi MCP, lalu menghasilkan MP4 lokal. |
| `render_status` | `render_id` | Status, path MP4 jika sudah selesai, serta lokasi log bila render gagal. |

Untuk versi pertama, implementasikan tiga tool awal dan pakai perintah HyperFrames di terminal untuk render. Tambahkan dua tool render sesudahnya. Status render disimpan ke disk supaya hasilnya masih bisa dicek. Jika klien menutup proses server saat render, tandai pekerjaan yang putus sebagai `interrupted` saat server berikutnya dibuka. Alur terminal tetap bisa dipakai ketika sesi MCP berhenti.

Satu hasil `inspect_reference` punya `schema_version`, `run_id`, ringkasan `metadata`, `cuts`, `audio` dan `artifacts`, serta `warnings` jika ada bagian yang gagal. Simpan JSON mentah dan lembar cuplikan di disk. Kembalikan teks ringkas ke chat agar hasil dari video panjang tetap mudah dibaca. Bila `create_project` dipanggil lagi dengan nama yang sama, laporkan bahwa foldernya sudah ada dan gunakan hasil sebelumnya tanpa menimpa edit.

[Base prompt](base-prompt-hyperframes.md) adalah sumber instruksi bersama. Setelah tool stabil, server bisa menyediakan prompt `remix_reference` dengan input `reference`, `topic`, dan `format`. Klien yang hanya mendukung tool tetap bisa memakai Markdown yang sama langsung dalam chat.

Hasil analisis yang dibaca agen sebaiknya menyebut waktu, pengamatan, dan dugaan terpisah. Contoh dari proyek kita.

```json
{
  "time_seconds": 3.08,
  "observed": "Diagram meredup dan tanda silang mulai muncul di atas judul.",
  "interpretation": "Jeda ini memberi penonton waktu membaca judul sebelum visualnya dibantah.",
  "adaptation": "Pakai jeda yang sama sebelum mencoret dugaan tentang topik baru."
}
```

Server membaca media dari `references/`, menulis analisis ke `runs/`, dan bekerja di proyek yang dibuat dalam `projects/`. Path dinormalisasi ke folder yang sesuai, termasuk ketika input berupa symlink. Panggil executable dengan daftar argumen dan simpan log proses ke stderr atau file supaya stdout khusus protokol MCP. Server memproses file secara lokal. Versi pertama menerima file video lokal karena itu membuat input dan hasilnya mudah diulang dari ketiga klien. Jika kamu meminta agen berbasis cloud membaca cuplikan, cuplikan yang dimasukkan ke chat dapat diproses oleh penyedia agen tersebut.

### Audio yang bisa dibedah dan diedit

1. **Analisis referensi.** `inspect_reference` menggabungkan info track dari `probe`, kandidat onset dari `events --map`, serta pengukuran jeda dan level dari FFmpeg. Tandai track yang absen, track yang ada tapi diam, dan track yang belum dianalisis sebagai keadaan berbeda. Peta onset membantu menunjuk waktu untuk didengar ulang. Identitas bunyi seperti VO, musik, ambience, atau SFX baru diberi label setelah ada bukti yang memadai. [Peta event HyperFrames](https://hyperframes.heygen.com/packages/cli#measure) · [Filter audio FFmpeg](https://ffmpeg.org/ffmpeg-filters.html)
2. **Catatan cue.** Catat `track`, `asset`, `start_seconds`, `duration_seconds`, `gain_db`, `fade_in_seconds`, `fade_out_seconds`, dan `visual_sync` di `audio-cues.json`. Sepakati `start_seconds` sebagai waktu global video dan sertakan frame jika fps konstan. Untuk perubahan terpisah di timeline, simpan VO, musik, ambience, serta SFX sebagai aset dan trek sendiri. Satu video contoh dengan SFX gabungan masih bisa dipakai sebagai fixture.
3. **Mix dan caption.** Ukur integrated loudness dan true peak setelah render. Catat target dari brief jika ada. Dengarkan kejernihan VO, cek efek pada frame yang benar, dan catat jeda yang disengaja. Pakai transkrip pengguna atau Whisper lokal sebagai opsi untuk dialog. Simpan SRT/VTT jika dibutuhkan. Model Whisper perlu tersedia di laptop dan hasilnya perlu ditinjau. [Transkripsi HyperFrames](https://hyperframes.heygen.com/packages/cli#transcribe)

Perintah untuk mengulang pengukuran audio pada MP4 contoh.

```sh
npx --yes hyperframes@0.10.33 measure events references/meong-monokrom.mp4 --map
ffmpeg -hide_banner -i references/meong-monokrom.mp4 -vn -af "silencedetect=noise=-40dB:d=0.2" -f null -
ffmpeg -hide_banner -i references/meong-monokrom.mp4 -vn -af "ebur128=peak=true" -f null -
```

Pada contoh, peta event memberi kandidat onset kuat pertama di **1,475 detik**. FFmpeg menunjukkan audio keluar dari bagian senyap di sekitar **1,48 detik**, sesuai cue gelas. Peta event memberi BPM kosong pada contoh SFX ini, jadi alur analisis bisa berjalan tanpa tempo musik. Nilai ambang `-40dB` dan `0.2` adalah pengaturan latihan untuk mendeteksi jeda. Ubah sesuai audio yang sedang diperiksa. Untuk satu cue pendek, cocokkan onset dengan frame yang sudah direncanakan, lalu putar klipnya untuk mengecek apakah sinkronnya terasa tepat.

Contoh transkripsi opsional untuk video lain yang berisi percakapan Indonesia. Buat folder `analysis/meong-dialog` dulu. Perintah meminta runtime Whisper lokal yang sudah tersedia, dan model bisa terunduh saat pertama dipakai.

```sh
npx --yes hyperframes@0.10.33 transcribe references/dialog.mp4 --dir analysis/meong-dialog --engine whisper --model small --language id --no-runtime-install --to srt
```

### Struktur repo yang diusulkan

```text
meong-video-mcp/
├── README.md
├── docs/
│   ├── rancangan-hyperframes-mcp.md
│   └── base-prompt-hyperframes.md
├── AGENTS.md, CLAUDE.md, GEMINI.md   # Masing-masing mengarahkan agen ke dokumen ini
├── package.json dan package-lock.json
├── src/
│   ├── server.ts                    # Entry point MCP stdio
│   ├── cli.ts                       # Entry point terminal untuk operasi yang sama
│   ├── inspect.ts                   # Probe, cut, dan cuplikan
│   ├── audio.ts                     # Peta onset, silence, peak, dan loudness
│   └── hyperframes.ts               # Scaffold, check, dan render
├── examples/meong-monokrom/        # Proyek contoh dari ZIP
├── references/                     # Video pengguna, diabaikan Git
├── projects/                       # Proyek yang dibuat saat bereksperimen, diabaikan Git
└── runs/                           # Laporan, log, dan hasil render, diabaikan Git
```

Perintah CLI yang dirancang untuk repo ini. Nama `video` akan dipetakan ke `dist/cli.js` setelah implementasi.

```sh
npm ci
npm run build
npm run video -- inspect references/meong-monokrom.mp4 --sample-seconds 2
npm run video -- create meong-kardus --template meong-monokrom
npm run video -- check meong-kardus
```

## Sambungkan setelah server dibangun

Perintah di bawah menjalankan executable yang sama. Ganti `/ABS/NODE` dengan path absolut ke `node` atau `node.exe`. Ganti `/ABS/REPO` dengan path repo di laptopmu. Pakai path executable Node secara eksplisit agar aplikasi desktop dan terminal memakai versi yang sama. Jalankan dari folder repo. `dist/server.js` adalah hasil build yang direncanakan.

| Klien | Pendaftaran | Cek |
| --- | --- | --- |
| Codex CLI | `codex mcp add meong-video -- "/ABS/NODE" "/ABS/REPO/dist/server.js"` | `codex mcp list`, lalu `/mcp` di sesi baru. [Dokumentasi Codex](https://developers.openai.com/codex/mcp) |
| Claude Code | `claude mcp add --transport stdio --scope local meong-video -- "/ABS/NODE" "/ABS/REPO/dist/server.js"` | `claude mcp list`, lalu `/mcp` di sesi repo. [Dokumentasi Claude Code](https://code.claude.com/docs/en/mcp) |
| Gemini CLI | `gemini mcp add --scope project --transport stdio meong-video "/ABS/NODE" "/ABS/REPO/dist/server.js"` | `gemini mcp list`, lalu `/mcp list` di folder repo yang kamu percayai. [Dokumentasi Gemini CLI](https://geminicli.com/docs/tools/mcp-server/) |

Untuk **Claude Desktop**, buka **Settings → Developer → Edit Config**, gabungkan entri ini dengan konfigurasi yang sudah ada, lalu buka ulang aplikasinya. Pada Windows, escape `\` di JSON atau pakai `/` dalam path. Pengujian edit HTML pertama ditargetkan ke klien coding di tabel. Claude Desktop ditargetkan untuk memanggil tool lokalnya. Panduan Gemini di sini memakai **Gemini CLI**. [Panduan Claude Desktop](https://modelcontextprotocol.io/docs/develop/connect-local-servers)

```json
{
  "mcpServers": {
    "meong-video": {
      "command": "/ABS/NODE",
      "args": ["/ABS/REPO/dist/server.js"]
    }
  }
}
```

## Checkpoint sebelum push ke GitHub

Setelah server berjalan, gunakan MCP Inspector untuk mengetes daftar tool dan panggilan `inspect_reference` sebelum menguji klien satu per satu. [MCP Inspector](https://modelcontextprotocol.io/docs/tools/inspector)

1. Dari folder yang baru, render ulang proyek meong dan catat versi Node, FFmpeg, dan HyperFrames yang berhasil.
2. Pakai MP4 contoh untuk tes kandidat cut, klip tanpa audio, cue efek pendek, dan teks yang muncul tanpa pergantian background. Fixture meong harus menghasilkan 1280 × 720, 30 fps, durasi 21 detik, satu lembar cuplikan dengan interval 2 detik, serta melaporkan efek pertama di sekitar 1,48 detik. Uji juga input yang tidak bisa didekode dan folder proyek yang sudah berisi edit, lalu pastikan laporan kegagalan memberi langkah pemulihan yang spesifik. Untuk kasus tanpa track audio, buat salinan MP4 lokal dengan `ffmpeg -i references/meong-monokrom.mp4 -c:v copy -an references/meong-silent.mp4`.
3. Dari Codex, Claude Code, dan Gemini CLI, cek tool yang ditemukan dan jalankan panggilan `inspect_reference` yang sama. Bandingkan durasi, ukuran, dan kandidat cut, serta audio yang terdeteksi. Jalankan juga smoke test Claude Desktop jika ingin mencantumkannya sebagai klien yang sudah diuji.
4. Commit kode, lockfile, dokumentasi, dan contoh milik kita. Setelah dokumen dipindahkan ke `docs/`, sesuaikan tautan ZIP dan MP4 dengan cara repo membagikan contoh. Sumber editnya ada di `examples/meong-monokrom/`. Simpan klip referensi dan hasil eksperimen di folder yang diabaikan Git. Setelah repo GitHub dibuat dan remote `origin` disetel, push branch kerja.

```sh
git switch -c meong-video-mcp
git add README.md docs/ AGENTS.md CLAUDE.md GEMINI.md package.json package-lock.json src/ examples/ .gitignore
git diff --cached --stat
git commit -m "Add local HyperFrames reference workflow"
git push -u origin meong-video-mcp
```

## Mulai lagi di chat baru

> Baca `rancangan-hyperframes-mcp.md`, `base-prompt-hyperframes.md`, dan proyek contoh `meong-monokrom/`. Kita sudah bikin video 21 detik memakai ikon kucing CSS, animasi GSAP, dan HyperFrames CLI. Aku ingin mengulang cara kita membedah gaya video dari referensi MP4 lokal, lalu bikin proyek baru yang bisa diedit. Mulai dengan merender ulang proyek contoh dan menjalankan probe, deteksi cut, lembar cuplikan, dan cek onset audio. Sesudah itu implementasikan tiga tool MCP awal. Satu server stdio harus bisa dipanggil dari Codex, Claude Code, dan Gemini CLI. Kerjakan lokal dulu.
