# 06 — Serah Terima Teknis Pengenalan Wajah (Untuk Tim IT Perusahaan)

Dokumen ini menjadi panduan teknis bagi tim IT **PT Hadi Scada Inovasindo** untuk melanjutkan investigasi, pengumpulan dataset, pemilihan strategi matching, kalibrasi ambang batas, dan persetujuan rilis biometrik.

---

## 1. Konfigurasi & Pipeline Saat Ini

| Parameter / Komponen | Nilai / Implementasi Saat Ini |
|---|---|
| Detector | YOLOv8 Face (`backend/models/model.pt`, `YOLO_CONF=0.5`, `YOLO_IMGSZ=640`, `YOLO_STRIDE=3`, `MIN_FACE_PX=100`, `FACE_CROP_MARGIN=0.1`) |
| Landmarker & Liveness | MediaPipe FaceLandmarker (`float16`), EAR blink (`EAR_THRESHOLD=0.2`, `2–15` frame), 6-point `cv2.solvePnP` yaw (`YAW_THRESHOLD_DEG=25.0`, `YAW_SIGN=1`) |
| Model Embedding | `facenet-pytorch` `InceptionResnetV1(pretrained="vggface2")` |
| Dimensi & Normalisasi | `512` dimensi `float32`, L2-normalized (`norm = 1.0`) |
| Preprocessing | `facenet_margin0.1_pil160_v1` — crop wajah (`margin=0.1`), PIL `BILINEAR` `160×160`, `(px - 127.5) / 128.0` |
| Enrollment | `5` pose kanonik (`front`, `left`, `right`, `up`, `down`), simpan baris terpisah di `face_embeddings`, minimal `3` valid (`BLUR_VAR_MIN=60.0`) |
| Verification | Maksimal `3` frame frontal (`FRONTAL_YAW_MAX_DEG=10.0`, fallback semua frame bila frontal kosong), rata-rata + re-normalize L2, cek konsistensi internal memakai `FACE_MATCH_THRESHOLD` |
| Strategi Matching Aktif | *Flat nearest-neighbor* (`EmbeddingCache.find_best_match`) atas seluruh vektor pose aktif |
| Ambang Produksi | **`FACE_MATCH_THRESHOLD = 1.0`** (belum dikalibrasi) |
| Release Gate | **`FACE_VERIFICATION_RELEASE_APPROVED = False`** (mengunci absensi operasional dengan `403 RELEASE_GATE_LOCKED`) |

---

## 2. Pemisahan Bukti Evaluasi (Jangan Digabung)

### A. Pilot Fisik Berlabel (Terkonfirmasi)
Satu sampel asli (`subj_01`) dan satu sampel tidak terdaftar (`unk_01`) pada uji pilot:

| Subjek | Ground Truth | `flat_nearest` | `front_only` | `normalized_centroid` | `top2_pose_mean` | Liveness | Hasil (`thr=1.0`) |
|---|---|---|---|---|---|---|---|
| `subj_01` | `GENUINE` | `0.4173` | `0.4173` | `0.4996` | `0.4991` | Lolos | Diterima (benar) |
| `unk_01` | `UNKNOWN` | **`0.8931`** | **`0.8931`** | **`0.9216`** | **`0.9032`** | Lolos | **Salah diterima (FA)** |

### B. Telemetri Historis SQLite (Ground Truth Tidak Tercatat Eksplisit)
Diperoleh dari audit `docs/audit/06-face-recognition-false-accept-investigation.md` (`backend/data/app.db`, perangkat Samsung Galaxy A12 `SM-A125F`):
- Jarak yang konsisten dengan subjek terdaftar: `0.4893 – 0.7363`.
- Jarak lintas-subjek antar 5 pose pendaftaran di DB: minimum **`0.9166`** (`Subject_1(up)` ↔ `Subject_2(right)`), sedangkan `front ↔ front` bernilai `1.0068`.
- Kasus batas/anomali: `att#17` (`0.9776`, diterima), `att#9` (`0.9856`, 1 frame kandidat, `ALREADY_CHECKED_OUT`), `att#11` (`1.0014`, ditolak `FACE_NOT_REGISTERED`).
- **Catatan:** Karena `is_trial=0` tidak menyimpan label *ground truth*, data ini tidak boleh digabungkan dengan dataset berlabel resmi.

### C. Hasil Pengujian Sintetis (Unit / API Tests)
Menguji logika kode, penyortiran top-K, rumus Euclidean, isolasi database, dan gerbang autentikasi menggunakan vektor konstruksi. **Bukan** bukti akurasi biometrik dunia nyata.

### D. Eksperimen Fisik yang Belum Selesai
- Protokol reproduksi FA-2 (24 capture: 3 subjek × 4 genuine + 2 relawan × 6 unknown_live).
- Matriks evaluasi 168 percobaan (`REAL`, `PRINT`, `SCREEN` × 2 varian × 2 pencahayaan × 2 jarak × 7 karyawan) pada unit Logitech USB Webcam.

---

## 3. Alat Diagnostik yang Tersedia (Branch `fix/face-recognition-false-acceptance`)

Seluruh alat diagnostik FA-2 dipertahankan utuh di branch **`fix/face-recognition-false-acceptance`** (commit `66a3460`) agar tidak mencemari cabang produksi utama:

| File / Simbol | Fungsi |
|---|---|
| `backend/app/services/embedding_cache.py` → `EmbeddingCache.find_top_k(query, k=2)` | Mengembalikan kandidat unik top-1/top-2 terurut `(distance, employee_id)` |
| `backend/app/services/matcher.py` → `compare_matching_strategies` | Menghitung 4 skor dari `mean_emb` yang sama |
| `score_flat_nearest` | Strategi A (baseline): jarak minimum ke seluruh pose individual |
| `score_front_only` | Strategi B: hanya menggunakan pose `front` |
| `score_normalized_centroid` | Strategi C: centroid L2-normalized per karyawan |
| `score_top2_pose_mean` | Strategi D: rata-rata 2 pose terdekat per karyawan |
| `backend/scripts/prepare_repro_db.py` | Membuat database terisolasi `backend/data/face_accept_repro.db` tanpa menyalin data produksi |
| `backend/scripts/run_repro_scan.py` | Harness dev-only untuk mengirim `dry_run=true`, `diagnostic_mode=true`, `ground_truth`, `subject_alias` |

> Telemetri diagnostik hanya aktif saat `APP_ENV=dev`, menggunakan alias pseudonim (`enrolled_<8hex>`), dan tidak mencatat gambar, video, embedding mentah, nama karyawan, atau kredensial.

---

## 4. Roadmap Kalibrasi untuk Tim IT Perusahaan

### Stage 1 — Pengumpulan Dataset Berpersetujuan
Kumpulkan sampel berizin eksplisit pada webcam fisik Logitech yang akan dipasang di lokasi kantor:
- Subjek karyawan terdaftar (*genuine*).
- Relawan tidak terdaftar (*unknown live identity*).
- Serangan presentasi terpisah: foto cetak (`PRINT`: 4R/A4), foto layar (`SCREEN: PHOTO`), dan video layar (`SCREEN: VIDEO`).
- Catat metadata non-sensitif: pseudonim subjek, `ground_truth`, model kamera, pencahayaan (`BRIGHT`/`DIM`), jarak (`50`/`100 cm`), sesi rekaman, jenis challenge, hasil matcher. Terapkan retensi minimal dan hapus video mentah setelah ekstraksi metrik.

### Stage 2 — Pemisahan Data (Anti-Leakage)
Pisahkan tegas:
1. **Enrollment data** (foto registrasi 5 pose).
2. **Calibration data** (untuk membandingkan strategi & kurva threshold).
3. **Validation data** (memeriksa generalisasi antar sesi/cahaya).
4. **Final holdout test data** (tidak boleh dipakai untuk menyetel threshold).

Evaluasi **penolakan wajah asing hidup (`UNKNOWN_LIVE`)** secara terpisah dari **deteksi serangan presentasi (`PRINT`/`SCREEN`)**.

### Stage 3 — Perbandingan Strategi Matching
Bandingkan `score_flat_nearest`, `score_front_only`, `score_normalized_centroid`, dan `score_top2_pose_mean` pada *query embedding* yang sama. Evaluasi juga dampak:
- Menolak/membatasi fallback frame non-frontal saat `frontal_frames == 0`.
- Menolak klip dengan hanya 1 frame kandidat (saat ini otomatis lolos konsistensi `0.0`).
- Memisahkan konfigurasi batas konsistensi intra-video (`EMBEDDING_CONSISTENCY_MAX_DIST`) dari `FACE_MATCH_THRESHOLD`.

### Stage 4 — Sweep Threshold Reproducible
Lakukan *threshold sweep* pada data kalibrasi untuk mengukur:
- Distribusi jarak *genuine* vs *impostor*.
- Kurva FAR, FRR, dan EER.
- Performa per kamera, per kondisi cahaya, dan per jarak.
- **Catatan:** Jangan menetapkan angka threshold final (mis. `0.80` atau `0.82`) sebelum ada bukti holdout independen yang mencukupi.

### Stage 5 — Pengujian Regresi & Persetujuan Rilis
Wajib lulus sebelum mengubah `FACE_VERIFICATION_RELEASE_APPROVED=true`:
- Tes penolakan identitas tidak terdaftar & salah identifikasi lintas karyawan.
- Tes regresi *active liveness* (blink, turn kiri-kanan, replay challenge).
- Tes regresi multi-pose dan validasi pada webcam fisik Logitech di lingkungan kantor nyata.
- Audit keamanan dan persetujuan risiko operasional (target FAR/FRR yang dapat diterima) oleh manajemen perusahaan.

---

## 5. Pembagian Kepemilikan (Ownership Transfer)

| Cakupan Kerja | Pemilik |
|---|---|
| Aplikasi web workstation, backend FastAPI, pipeline CV dasar, logika jadwal WIB, CRUD karyawan & ID otomatis, laporan/CSV, alat diagnostik FA-2, test otomatis, dokumentasi serah terima | **Mahasiswa KP (Selesai)** |
| Pengumpulan dataset karyawan & relawan lebih besar, uji fisik webcam Logitech kantor, pemilihan strategi matching final, kalibrasi `FACE_MATCH_THRESHOLD`, penetapan target FAR/FRR, persetujuan `FACE_VERIFICATION_RELEASE_APPROVED=true` | **Tim Teknis / IT PT Hadi Scada Inovasindo** |
