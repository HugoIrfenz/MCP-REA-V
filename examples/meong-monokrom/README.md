# Kenapa Kucing Dibilang Nakal? — Monokrom

Proyek HyperFrames 21 detik dalam format 16:9. Versi ini memakai tata letak diagram dari [referensi UrbanBlueprints](https://vt.tiktok.com/ZSGYLEVgs/) dengan ikon kucing geometris, teks putih, latar gelap bertitik, dan satu garis dasar pada semua adegan.

## Buka preview

Siapkan Node.js 22.19 atau lebih baru dan FFmpeg. Ekstrak ZIP, masuk ke folder `meong-monokrom` di terminal, lalu jalankan perintah preview.

```sh
npx --yes hyperframes@0.10.33 preview
```

Jalankan perintah berikut dari folder yang sama untuk mengekspor MP4.

```sh
npx --yes hyperframes@0.10.33 render --output kenapa-kucing-dibilang-nakal-monokrom.mp4
```

## Lanjut edit dari sini

- `style.css` menyimpan bentuk ikon di `.cat-icon` dan pengaturan cahaya di `--glow`.
- `compositions/hook.html` mengatur gelas jatuh dan kemunculan tanda silang secara bertahap.
- `compositions/explore.html` mengungkap garis lengkung dari kucing ke gelas. Ubah angka `0.48` di baris `.explore-arc` untuk memajukan atau memundurkan kemunculannya.
- `index.html` menentukan urutan dan durasi adegan. Bunyi kecil memakai trek `assets/sfx.wav` dari versi vertikal.

Rujukan isi tersedia di [Cornell Feline Health Center](https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/feline-health-topics/feline-behavior-problems-destructive-behavior) dan [Zoetis Petcare](https://www.zoetispetcare.com/blog/article/why-cats-knock-things-over).
