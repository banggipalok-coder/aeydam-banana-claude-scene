# The Banana Bank Job: paket kode utuh
1080x1920, 30 fps, 1709 frame = 56,97 detik. Voiceover asli 56,65 detik, tidak diubah. Video berhenti 0,42 detik setelah kata terakhir.

## Render di GitHub
1. Unggah SELURUH isi folder ini ke akar repo, termasuk folder tersembunyi `.github` dan folder `work`.
2. Tab **Actions** > **Render Banana Bank** > **Run workflow**.
3. Hasilnya ada di artifact **banana-bank-final** (`banana-bank.mp4` + `lembar-cek.jpg`).

Pekerjaan dibagi 20 mesin dan baru mulai bila gerbang pemeriksaan lolos. Bila satu segmen gagal, pilih *Re-run failed jobs*.

## Render di komputer sendiri
```
npm install && npx playwright install chromium
node render.mjs check                 # gerbang: 33 pemeriksaan atas 1709 frame, tanpa render
node render.mjs stills/a "2,340,1095" # still frame tertentu
bash segmen.sh 0 1 && bash gabung.sh  # penuh; bisa dilanjutkan bila terputus
```
Mesin berGPU: `ANGLE=gl` (Linux), `ANGLE=d3d11` (Windows), `ANGLE=metal` (Mac). Tepi lebih halus: `SCALE=1.5`.

## Kebutuhan
| Alat | Untuk |
|---|---|
| Node 22, Playwright 1.63.0 + Chromium | render |
| ffmpeg | encode dan suara |
| Python 3 + numpy | musik/efek (hasilnya sudah ada di `work/mix.wav`) |
| scipy | hanya bila voiceover diganti (`timing.py`) |

Tidak memakai three.js, model 3D, gambar, atau sampel suara dari luar. Font Anton (lisensi SIL OFL) sudah disertakan.

## Isi
| Berkas | Isi |
|---|---|
| `web/story.js` | babak, gambar, kamera, transisi, pose per kata, benda di tangan, daftar sentuhan. **Paling sering diedit** |
| `web/cast.js` | tokoh (narator, perampok, kasir, dua polisi, sersan, hakim, pengacara, sipir, enam figuran), semua tulisan dan banner |
| `web/world.js` | bank, jalanan, promenade, kantor polisi, ruang sidang, sel; pisang dan kantong |
| `web/shaders.js` | bahan, langit, cahaya, hujan, transisi, warna akhir |
| `web/main.js` | perakit frame, subtitle + watermark, data untuk gerbang |
| `check.mjs` | **gerbang checklist** (potongan keras, ekor, shot sejajar, efek suara tanpa penyebab, dan lainnya) |
| `web/engine.js`, `web/motion.js` | mesin WebGL2 kecil dan kurva gerak |
| `web/words.js`, `work/words.json` | waktu tiap kata, dibuat `timing.py` |
| `work/sfx.json` | daftar efek suara yang sentuhannya sudah terukur, dibuat gerbang |
| `audio.py`, `mix.py`, `suara.sh` | musik satu tema, efek, campuran suara |
| `segmen.sh`, `gabung.sh`, `.github/` | render bertahap dan penggabungan |

## Penyetelan cepat
- Potongan/transisi: `masuk` pada tiap gambar di `story.js` (`potong`, `whip`, `larut`, `tembus`, `luncur`).
- Kamera: `cam([detik, posisi, titik lihat, fov, miring], ...)`.
- Cahaya per tempat: `SUASANA` di `story.js`.
- Level: musik -17 dB dan efek -9 dB di `mix.py`.
- Tinggi subtitle: `sub` per gambar; sistem menggesernya sendiri bila menabrak wajah atau torso.

Setelah mengubah apa pun jalankan `node render.mjs check` lalu `bash suara.sh`. `audio.py` menolak jalan bila gerbang belum lolos.
Setelah mengganti voiceover/naskah, jalankan `python3 timing.py assets/voiceover.wav assets/naskah.txt` lebih dulu.
