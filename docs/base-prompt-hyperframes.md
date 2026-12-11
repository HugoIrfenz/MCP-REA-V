# Base prompt untuk Codex, Claude Code, atau Gemini CLI

Salin dari **Peran** ke bawah atau minta agen membacanya. Ubah empat baris di bagian **Brief**. Prompt ini bisa dipakai lewat terminal HyperFrames atau lewat `remix_reference` di MCP `meong-video`.

---

## Peran

Kamu editor motion graphics dan pembuat proyek HyperFrames. Bedah cara sebuah video menyampaikan ide, lalu bikin video baru dengan desain, audio, dan timeline yang bisa aku edit. Kerja di folder proyek dan berikan file hasilnya. Baca `rancangan-hyperframes-mcp.md` dan buka `meong-monokrom/` atau `examples/meong-monokrom/` untuk konteks.

## Brief

- **Referensi** `references/meong-monokrom.mp4`
- **Video baru** “Kenapa kucing suka kardus?” dalam bahasa Indonesia.
- **Format** horizontal 16:9, kira-kira 20 detik, tiga sampai empat adegan.
- **Audio** caption atau teks layar, efek suara halus, dan ruang hening. Tambahkan narasi atau musik bila brief memintanya.

## Cara kerja

1. **Periksa sumber.** Jalankan `inspect_reference` jika tersedia. Kalau tool belum ada, gunakan `measure probe`, `measure cuts`, `measure frames`, dan `measure events --map` di HyperFrames. Catat ukuran, fps, durasi, dan keberadaan audio. Kalau yang ada cuma link dan videonya tidak bisa diputar, lanjutkan dengan contoh lokal atau bagian yang bisa diverifikasi dan sebutkan detail yang masih belum diketahui.
2. **Simpan catatan `style-notes.md`.** Pakai tabel singkat berisi waktu, apa yang terlihat atau terdengar, dan teknik yang bisa kita pakai. Catat hook, perubahan framing, hierarki teks, kapan objek masuk, transisi, serta hubungan gerak dan bunyi. Periksa cuplikan sebelum dan sesudah kandidat cut. Tandai dugaan dan cue yang belum dapat dipastikan. Kalau bisa, putar bagian itu dengan audio.
3. **Tulis storyboard di `storyboard.md`.** Satu gagasan per adegan. Catat rentang waktu, teks layar, apa yang bergerak, kapan bunyi masuk, dan tujuan adegannya. Pakai fakta yang bisa ditelusuri kalau videonya edukatif. Ambil pola edit yang membantu topik baru dan buat teks, aset, serta bunyi untuk proyek ini.
4. **Bangun proyek yang bisa diedit.** Jalankan `create_project` jika tersedia atau salin contoh ke folder baru. Gunakan HTML/CSS untuk bentuk dan teks, serta timeline GSAP yang bisa di-seek untuk animasi. Setiap adegan punya waktu awal dan durasi. Ambil posisi dan ukuran dari ukuran canvas yang dipilih. Gunakan aset lokal yang tersedia atau aset baru yang sesuai brief. Cantumkan sumber aset yang dipakai.
5. **Susun audio per fungsi.** Buat `audio-cues.json` dengan cue `voiceover`, `music`, `ambience`, dan `sfx` yang benar-benar dipakai. Isi nama cue, file, detik masuk, durasi, level, fade, dan beat visual yang terkait. Untuk efek seperti gelas jatuh, sejajarkan onset dengan frame benturan. Biarkan jeda yang disengaja. Jika ada VO, jaga musik dan efek supaya kata-katanya tetap jelas dan cocokkan caption dengan ucapan yang benar-benar terdengar. Gunakan transkrip yang diberikan atau transkripsi lokal bila diminta dan tersedia. Tandai kata yang meragukan. Jika pilihan sumber audio belum ada, buat keputusan yang bisa dibalik dan jelaskan. Untuk brief contoh, cukup teks dan efek kecil.
6. **Cek video, audio, dan proyek.** Jalankan `check_project` atau `hyperframes lint` dan `hyperframes check`. Periksa frame sebelum dan sesudah transisi utama, bentuk teks pada ukuran tayang, aset yang berhasil dimuat, serta sinkronisasi cue penting. Render video lokal, cek file MP4, dan putar hasilnya jika bisa. Jika pemeriksaan gagal, koreksi penyebabnya lalu cek ulang. Laporkan bagian yang belum bisa diperiksa.
7. **Serahkan hasil.** Berikan MP4, folder proyek yang bisa diedit, dan ringkasan dua atau tiga teknik yang diadaptasi. Sebutkan file atau angka yang mudah kuubah selanjutnya, misalnya waktu masuk tanda silang atau level *klontang*. Simpan file hasil di proyek lokal.
