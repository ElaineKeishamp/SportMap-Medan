# SportMap Medan

## Tentang proyek

SportMap Medan adalah website peta interaktif yang menampilkan fasilitas olahraga dari survei di Kota Medan. Data peta diolah menggunakan QGIS dan ditampilkan dengan Leaflet.

## Cara menggunakan

1. Ekstrak arsip ZIP dan buka `index.html` di browser.
2. Cari fasilitas berdasarkan nama atau gunakan filter yang tersedia.
3. Klik titik pada peta untuk melihat detail, foto, atau membuka rute di Google Maps.
4. Untuk menggunakan peta jalan, buka terminal di folder proyek dan jalankan `py -m http.server 8000` di Windows atau `python3 -m http.server 8000` di macOS atau Linux. Buka [localhost:8000](http://localhost:8000/) dengan koneksi internet.

## Isi proyek

| File atau folder | Isi |
| --- | --- |
| `index.html` | Halaman utama website |
| `assets/` | Tampilan, kode interaksi, Leaflet, font, dan foto fasilitas |
| `data/` | Data fasilitas dan kecamatan, statistik, dan layer analisis |
| `scripts/bundle-data.py` | Membuat ulang data untuk mode yang dibuka langsung dari browser |

## Kegunaan

- Mencari lokasi dan informasi fasilitas olahraga yang tercatat dalam survei.
- Melihat persebaran, jumlah, kepadatan, dan jangkauan fasilitas pada peta.
- Membagikan tampilan peta atau mengunduh hasil pencarian dalam format GeoJSON.
