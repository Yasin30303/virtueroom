# PRD — Virtual House Tour Website (3D Interaktif)

## 1. Gambaran Proyek
Website Virtual House Tour interaktif berbasis web dengan sudut pandang **First-Person Perspective (FPP)** sehingga pengunjung dapat berjalan masuk ke dalam kamar, berinteraksi dengan pintu/saklar/perabot, dan melihat perubahan suasana langit pagi, siang, sore, dan malam secara real-time.

## 2. Tech Stack
- **Framework/Build:** Vite + Vanilla TS + Three.js
- **Loader:** `GLTFLoader` + `DRACOLoader` (karena aset `.glb` memakai kompresi Draco)
- **HDRI Loader:** `RGBELoader` (untuk file `.hdr` di `public/hdri/`)

## 3. Daftar Aset & Mapping Objek Blender
- **Model Utama:** `/models/virturoom4.glb`
- **Langit 360°:** `/hdri/morning.hdr`, `/hdri/midday.hdr`, `/hdri/dusk.hdr`, `/hdri/night.hdr`
- **Objek Interaktif & Animasi:**
  - Klik `Body8` (daun pintu) -> Toggle animasi `bukapintu1` (buka/tutup maju-mundur)
  - Klik `Body8.001` (daun pintu) -> Toggle animasi `bukapintu2` (buka/tutup maju-mundur)
  - Klik `Cube.001_Switch_0` -> Toggle animasi `saklar1` + nyala/matikan cahaya `lampufodalam` & `emissiveIntensity` material `Lampu_LED_Diffuser_Nyala`
  - Klik `Cube.001_Switch_0.001` -> Toggle animasi `saklar2` + nyala/matikan cahaya `lampufoluar` & `emissiveIntensity` material `Lampu_LED_Diffuser_Nyala`
  *(sesuaikan dengan nama pasti dari Blender Anda)*

## 4. Fitur Utama (Acceptance Criteria)
1. **Layar Pembuka & Loading:**
   - Tampilkan persentase loading `.glb`.
   - Tombol **"Mulai Tour"** yang mengaktifkan mode FPP (Pointer Lock).
2. **Navigasi First-Person (FPP):**
   - Ketinggian mata kamera `1.6 m` dari permukaan lantai.
   - Gerak dengan `W A S D` / tombol panah, menoleh 360° dengan mouse, tekan `Esc` untuk membebaskan kursor.
   - Deteksi tabrakan (*collision*) sederhana dengan dinding/objek agar pengunjung tidak menembus tembok (kecuali melewati pintu saat pintu sudah dibuka!).
3. **Interaksi Klik dengan Crosshair:**
   - crosshair dot di tengah layar.
   - Saat mengarah ke objek interaktif (pintu/saklar), muncul label petunjuk seperti *"Klik untuk Membuka Pintu"* atau *"Klik untuk Menyalakan Lampu"*.
4. **Langit 360° & Waktu Real-Time:**
   - Mode **Auto Real-Time** membaca jam lokal (`new Date()`):
     - `05:30–09:00` (Pagi), `09:00–15:30` (Siang), `15:30–18:30` (Sore), `18:30–05:30` (Malam).
   - Mengubah background & pencahayaan HDRI + arah/warna `DirectionalLight` (matahari/bulan).
   - Sediakan **widget kecil di pojok layar** untuk memilih mode waktu secara manual (`Auto` | `Pagi` | `Siang` | `Sore` | `Malam`) agar mudah diuji kapan saja.
5. **UI/HUD Minimalis:**
   - Petunjuk kontrol singkat (`WASD` Jalan, `Klik` Interaksi) dan tombol *Reset Posisi*.