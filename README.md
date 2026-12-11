# Meong Video MCP

Server MCP dan CLI lokal untuk menganalisis video referensi, membuat proyek HyperFrames, merender hasil, dan menguji kesamaan video. Analisis menyimpan kandidat cut dan onset, lembar cuplikan, waveform, level audio, serta jeda. Implementasi memakai MCP SDK v2 via stdio. [Dokumentasi SDK](https://ts.sdk.modelcontextprotocol.io/v2/serving/stdio)

## Setup

Siapkan Node.js 22.19 ke atas, FFmpeg dengan encoder `libx264`, dan `ffprobe`. Jalankan dari folder yang memuat `package.json`.

```sh
npm ci
npm run build
npm exec -- hyperframes browser ensure
npm exec -- hyperframes doctor
npm test
```

`MEONG_WORKSPACE` dapat menunjuk ke folder kerja absolut lain. Jika kosong, server memakai folder repo. Letakkan input sendiri di `references/`. Server menulis proyek ke `projects/` dan laporan serta output render ke `runs/`. Ketiga folder itu diabaikan Git. `MEONG_FFMPEG` dan `MEONG_FFPROBE` menerima path executable absolut jika perintahnya belum ada di PATH. Jika perlu, `HYPERFRAMES_BROWSER_PATH` menerima path browser untuk render dan pemeriksaan.

## CLI lokal

```sh
npm run video -- inspect references/video.mp4 --sample-seconds 2
npm run video -- create meong-kardus
npm run video -- check meong-kardus
npm run video -- render meong-kardus
```

Untuk membangun timeline referensi, pakai `run_id` dari `inspect`, lalu buat proyek dan render.

```sh
npm run video -- rebuild video-exact --inspection RUN_ID
npm run video -- check video-exact
npm run video -- render video-exact --mode exact
npm exec -- hyperframes preview projects/video-exact
```

`rebuild` menerima `--markers 90,240` untuk menambahkan batas shot pada nomor frame berbasis nol. Timeline memakai subkomposisi yang bisa ditrim dan dipindah. Audio mix ada di trek tersendiri. Kandidat deteksi visual dan audio tersedia untuk dicek ulang di `runs/<run_id>/`.

Mode `exact` menyusun seluruh rentang sumber lewat FFmpeg dan menguji hash SHA-256 setiap frame terdekode beserta timestamp, serta hash PCM 24-bit dari audio. Hasil yang gagal verifikasi tetap punya laporan. Mode ini mendukung sumber CFR dengan timestamp awal nol, piksel 8-bit `yuv420p`, dimensi genap, orientasi tanpa rotasi, dan maksimal satu trek AAC. Aset sumber dan komposisi yang dibuat diperiksa sebelum ekspor. Untuk memasukkan perubahan HTML atau aset, jalankan `--mode hyperframes`. Proyek dari MP4 memakai footage per shot dan satu mix audio, jadi teks, ilustrasi, dan stem audio yang sudah menyatu di dalam MP4 perlu digambar atau dibuat lagi untuk diedit sendiri.

## Pakai sebagai MCP

Setelah `npm run build`, masukkan path absolut executable Node dan `dist/server.js`. Jalankan perintah dari folder repo. Pilih baris yang sesuai dengan klienmu.

```sh
codex mcp add meong-video -- "/ABS/NODE" "/ABS/REPO/dist/server.js"
claude mcp add --transport stdio --scope local meong-video -- "/ABS/NODE" "/ABS/REPO/dist/server.js"
gemini mcp add --scope project --transport stdio meong-video "/ABS/NODE" "/ABS/REPO/dist/server.js"
```

Claude Desktop memakai entri `mcpServers` berikut di konfigurasi lokal. Buka **Settings → Developer → Edit Config**, gabungkan entrinya, lalu buka ulang aplikasi.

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

| Tool | Tugas |
| --- | --- |
| `inspect_reference` | Analisis MP4 lokal. `include_sheet: true` bisa melampirkan lembar cuplikan pertama. |
| `create_project` | Salin contoh animasi meong dan pertahankan perubahan jika namanya sudah ada. |
| `rebuild_reference` | Susun proyek HyperFrames per shot dari sebuah hasil inspeksi. |
| `check_project` | Jalankan lint dan pemeriksaan browser HyperFrames. |
| `start_render` | Mulai ekspor dan dapatkan ID tanpa menunggu. Pertahankan sesi terbuka selama render. |
| `render_status` | Baca kemajuan akhir, file hasil, lokasi laporan, atau detail kegagalan. |

Prompt MCP `remix_reference` memakai [base prompt](docs/base-prompt-hyperframes.md). Markdown itu juga bisa langsung dibaca agen tanpa prompt MCP. Panduan pendaftaran klien ada di dokumentasi resmi masing-masing. [Codex](https://developers.openai.com/codex/mcp) · [Claude Code](https://code.claude.com/docs/en/mcp) · [Gemini CLI](https://geminicli.com/docs/tools/mcp-server/) · [Claude Desktop](https://modelcontextprotocol.io/docs/develop/connect-local-servers)

Tes lokal menggunakan klien SDK resmi pada handshake modern dan legacy, termasuk inspeksi audio, sumber tanpa trek audio, input rusak, percobaan path keluar, proyek yang sudah berisi edit, dan verifikasi frame/audio. Aplikasi Claude dan Gemini tidak terpasang di mesin ini, jadi status tes aplikasi tersebut masih terbuka. Data media pribadi dari uji lampiran disertakan hanya di paket rekonstruksi yang terpisah.
