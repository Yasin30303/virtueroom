# Project Rules for Antigravity Agent

- Gunakan Three.js versi terbaru dengan Vite.
- Model `.glb` menggunakan kompresi Draco (`DRACOLoader`); salin file decoder Draco dari `node_modules/three/examples/jsm/libs/draco/gltf/` ke `public/draco/` agar bekerja offline tanpa error CORS.
- Sebelum menulis kode interaksi pintu/saklar/lampu, inspeksi nama node, material, light, dan animation clips di `public/models/virturoom4.glb` agar tidak salah nama.
- Wajib atur `renderer.toneMapping = THREE.ACESFilmicToneMapping`, `renderer.toneMappingExposure` yang seimbang (~0.9–1.0), dan `renderer.outputColorSpace = THREE.SRGBColorSpace` agar tampilan tidak terlalu silau/overexposed.
- Untuk animasi pintu/saklar, gunakan `LoopOnce` dengan `clampWhenFinished = true` dan toggle `timeScale` (`1` / `-1`) untuk buka-tutup.
- Pastikan seluruh UI dan petunjuk kontrol di layar menggunakan Bahasa Indonesia.