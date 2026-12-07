# Laporan Investigasi & Perbaikan Reliabilitas Verifikasi Video Liveness (Phase 5.2.2)

**Tanggal:** 2026-12-07
**Perangkat Target:** Samsung Galaxy A12 (`SM-A125F`, Android 12) + Backend Windows (`uvicorn` single-worker)
**Scope:** Menelusuri kegagalan intermiten `server disconnected / network error` saat backend mulai memproses video verifikasi absensi tanpa menyebabkan crash proses backend.

---

## 1. Ringkasan Akar Masalah (Confirmed vs Unresolved)

### Fakta & Penyebab yang Terkonfirmasi
1. **Kegagalan terjadi sebelum atau di tengah penerimaan respons HTTP, bukan crash backend:**
   Inspeksi `backend/data/app.db` menunjukkan bahwa dua percobaan A12 yang berhasil terekam penuh di tabel `verification_attempts` (`149 frames`, `3.88–4.11 s`), sedangkan percobaan A12 yang memunculkan error jaringan di UI **tidak meninggalkan baris apa pun** di `verification_attempts`. Ini membuktikan `useScanMachine.ts` masuk ke cabang fallback `!err.response` karena klien Axios tidak pernah menerima HTTP response yang utuh.
2. **Race Condition HTTP Keep-Alive Socket antara `/challenge` dan `/verify`:**
   Siklus scan di frontend memanggil `POST /api/v1/attendance/challenge` di `t = 0s`, lalu melakukan hitung mundur `preparing` (`3s`) dan perekaman video liveness (`5s`, total jeda idle `~8s`) sebelum mengirim `POST /api/v1/attendance/verify`. Default Uvicorn `timeout_keep_alive` adalah **5 detik**. Akibatnya, koneksi HTTP/1.1 keep-alive yang di-pool oleh Android OkHttp dari `/challenge` berada tepat di ambang penutupan socket server-side saat stream `multipart/form-data` video (yang tidak repeatable) mulai diunggah, memicu `network error` / connection reset intermiten.
3. **Model Lock Gap & Event-Loop Visibility di Endpoint `/verify`:**
   - Sebelumnya `verify_attendance` berjalan sebagai synchronous `def` dan tidak memisahkan tahap async upload read dari worker thread inferensi CPU atau mengecek `request.is_disconnected()` setelah inferensi.
   - `FaceDetector` (YOLOv8) dan `FaceRecognizer` (FaceNet) belum memakai `threading.Lock()` (baru `MediaPipeLandmarkExtractor` yang memiliki lock).
   - Frontend memakai timeout default `30_000 ms`, pesan error jaringan tidak membawa `reqId` korelasi maupun pembeda `ECONNABORTED` vs putus koneksi, dan `useScanMachine.ts` belum memiliki `inFlightRef` guard eksplisit terhadap pemicuan ganda.

### Variabel Runtime yang Belum Teruji Ulang di Perangkat Fisik
- Kondisi real-world Wi-Fi LAN, thermal throttling `SM-A125F`, atau Expo Go background socket handling **belum** diuji ulang secara berulang di perangkat fisik setelah patch ini ditulis (karena sesi verifikasi akhir dijalankan via probe lokal Uvicorn pada host Windows).

---

## 2. Bukti Log Terkorelasi (`X-Request-ID` & Stage Timestamps)

Setiap percobaan scan kini membawa header `X-Request-ID` (`scan-...` di FE / `probe-...` di test) yang tercatat di setiap tahap backend:

```text
INFO app.api.v1.attendance [req=probe-long_150f-ff30e6] stage=challenge_issued kind=turn att_type=check_in ttl=30
INFO app.api.v1.attendance [req=probe-long_150f-ff30e6] stage=request_received challenge_id=... content_length=511057 dry_run=None
INFO app.api.v1.attendance [req=probe-long_150f-ff30e6] stage=upload_completed upload_ms=0 size_bytes=510753 filename=long_150f.mp4 content_type=video/mp4
INFO app.services.verification [req=probe-long_150f-ff30e6] stage=decode_started
INFO app.services.verification [req=probe-long_150f-ff30e6] stage=decode_completed decode_ms=123 frames=150 fps=30.00 duration_s=5.00 res=480x640
INFO app.services.verification [req=probe-long_150f-ff30e6] stage=yolo_started stride=3
INFO app.services.verification [req=probe-long_150f-ff30e6] stage=yolo_completed yolo_ms=2371 sampled=50 no_face=0 multi_face=0
INFO app.services.verification [req=probe-long_150f-ff30e6] stage=landmarks_started frames=150
INFO app.services.verification [req=probe-long_150f-ff30e6] stage=landmarks_completed landmarks_ms=2364 frames_with_face=150
INFO app.services.verification [req=probe-long_150f-ff30e6] stage=liveness_started kind=turn
INFO app.services.verification [req=probe-long_150f-ff30e6] stage=liveness_completed liveness_ms=0 passed=False reason=TURN_SEQUENCE_NOT_COMPLETED
INFO app.api.v1.attendance [req=probe-long_150f-ff30e6] stage=attendance_db_started accepted=False reason=LIVENESS_FAILED dry_run=False
INFO app.api.v1.attendance [req=probe-long_150f-ff30e6] stage=response_sent http_status=200 status=rejected reason=LIVENESS_FAILED db_ms=10 total_ms=4887
```

Pada skenario simulasi putus koneksi klien setelah upload (`timeout=1.0s` saat inferensi 5 detik berjalan):

```text
WARNING app.api.v1.attendance [req=probe-abort-39df39] stage=client_disconnected phase=post_inference accepted=False reason=LIVENESS_FAILED
```

Backend mendeteksi disconnect klien, membatalkan penulisan absensi/DB, membersihkan file temporer, dan tetap siap menerima request berikutnya tanpa crash.

---

## 3. Pengukuran Waktu per Tahap (`app.db` & Probe Uvicorn Live)

### A. Data Historis Samsung Galaxy A12 di `backend/data/app.db`
Kedua percobaan nyata berikut diterima (`accepted=1`) dengan video 149 frame (`~29.93 fps`):

| Mode | Challenge | `decode_ms` | `yolo_ms` | `landmarks_ms` | `facenet_ms` | `total_ms` | `effective_fps` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `check_in` | `turn` | 576 | 1858 | 1508 | 163 | 4112 | 36.24 |
| `check_out` | `turn` | 319 | 1887 | 1490 | 182 | 3882 | 38.38 |

### B. Controlled Live Uvicorn Probe (Port `8765`, `timeout_keep_alive=5`, Isolated Temp DB)
Klip `480x640` `mp4v` `30 fps` (pendek 60 frame `199,175 B`, panjang 150 frame `510,753 B`):

- **S1 — Idle `/api/v1/health`:** `5.1 ms`, `3.3 ms`, `3.0 ms` (semua `200 OK`).
- **S2 — Short 60f (`2.0s`):** `wall_ms = 2395.8`, `decode = 137 ms`, `yolo = 1218 ms`, `landmarks = 987 ms`, `total_ms = 2347`.
- **S2 — Long 150f (`5.0s`):** `wall_ms = 4916.4`, `decode = 123 ms`, `yolo = 2371 ms`, `landmarks = 2364 ms`, `total_ms = 4862`.
- **S3 — Concurrent `/health` saat inferensi 150f (`wall_ms = 5001.9`):** 8 ping beruntun selama inferensi menghasilkan `(200, 7.8 ms)`, `(200, 6.4 ms)`, `(200, 5.2 ms)`, `(200, 4.7 ms)`, `(200, 5.7 ms)`, `(200, 4.4 ms)`, `(200, 4.3 ms)`, `(200, 6.2 ms)`.
- **S4 — 3x Repeated 150f Scans:** `wall_ms = [4939.5, 4838.1, 4890.9]`, rata-rata `4889.5 ms`, 0 error.
- **S5 — Jeda Keep-Alive 6.0s (> 5s `timeout_keep_alive`) antara `/challenge` dan `/verify`:** `status = 200`, `wall_ms = 5133.9`, tidak ada stale socket error.
- **S6 — Client `ReadTimeout` (`1.0s`) + Recovery:** Request abort terdeteksi `[req=probe-abort-39df39] stage=client_disconnected phase=post_inference`, `/health` tetap `200 OK`, scan pemulihan 60f sukses (`200`, `2273.0 ms`), dan file temporer `att_*` yang tersisa = `[]` (nol leak).

---

## 4. Timeout Klien vs Durasi Backend & Responsivitas `/health`

- **Timeout Klien:** Default `apiClient` di `frontend/src/api/client.ts` tetap `30_000 ms` untuk endpoint ringan, sedangkan `verifyAttendance()` di `frontend/src/api/attendance.ts` kini menetapkan `VERIFY_TIMEOUT_MS = 45_000 ms` agar memberi ruang untuk upload video Wi-Fi LAN + inferensi CPU 150 frame (~`4–5 s` pada beban normal, lebih lama saat laptop throttling/multi-request).
- **Responsivitas `/health`:** Terbukti dari S3 bahwa endpoint `/health` tetap merespons dalam **4.3–7.8 ms** selama inferensi 5 detik berlangsung penuh di threadpool (`run_in_threadpool`), mengonfirmasi event loop FastAPI tidak terblokir.

---

## 5. Daftar File yang Diubah & Alasannya

### Backend
- [`backend/app/services/detector.py`](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/backend/app/services/detector.py): Menambahkan `threading.Lock()` di sekitar `self._model.predict(...)` untuk mencegah race condition saat pemanggilan paralel di threadpool.
- [`backend/app/services/recognizer.py`](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/backend/app/services/recognizer.py): Menambahkan `threading.Lock()` di sekitar `self._model(face_tensor)` untuk melindungi inferensi FaceNet.
- [`backend/app/services/verification.py`](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/backend/app/services/verification.py): Menambahkan parameter `request_id`, memperluas `PipelineTimings` (`frames_decoded`, `frames_with_face`, `video_duration_s`, `video_resolution`), dan menambahkan log terstruktur `[req=...]` per tahap (`decode`, `yolo`, `landmarks`, `liveness`, `facenet`, `match`) tanpa mencatat data sensitif.
- [`backend/app/api/v1/attendance.py`](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/backend/app/api/v1/attendance.py): Menambahkan korelasi `X-Request-ID`, header `Connection: close` di `/challenge` dan `/verify`, pembacaan stream upload bounded secara async (`_read_bounded_upload`), eksekusi `run_in_threadpool(pipeline.verify_bytes, ...)`, pengecekan `await request.is_disconnected()` pra- dan pasca-inferensi (HTTP `499` + skip DB write), serta pelacakan `upload_ms`, `db_ms`, dan `total_ms`.
- [`backend/tests/test_attendance_reliability.py`](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/backend/tests/test_attendance_reliability.py): Menambahkan 6 regression test reliabilitas lifecycle, disconnect, temp cleanup, liveness-before-FaceNet gating, responsivitas `/health`, dan lock model.

### Frontend
- [`frontend/src/features/attendance/scanDiagnostics.ts`](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/frontend/src/features/attendance/scanDiagnostics.ts): Helper murni TypeScript untuk `VERIFY_TIMEOUT_MS = 45_000`, `createScanRequestId()`, dan `formatVerifyError()` (klasifikasi error timeout vs putus jaringan dengan tag `[reqId]`).
- [`frontend/src/api/attendance.ts`](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/frontend/src/api/attendance.ts): Mengirim header `Connection: close` dan `X-Request-ID` pada `/attendance/challenge` dan `/attendance/verify`, serta memakai `timeout: VERIFY_TIMEOUT_MS`.
- [`frontend/src/features/attendance/useScanMachine.ts`](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/frontend/src/features/attendance/useScanMachine.ts): Menambahkan guard `inFlightRef`, korelasi `reqId` per siklus scan, log diagnostik `[scan]` terukur, dan klasifikasi error melalui `formatVerifyError()`.
- [`frontend/tests/frontend_helpers.test.mjs`](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/frontend/tests/frontend_helpers.test.mjs): Menambahkan test unit untuk `VERIFY_TIMEOUT_MS`, `createScanRequestId`, dan `formatVerifyError`.

---

## 6. Verifikasi Otomatis

Seluruh pemeriksaan berikut lulus setelah perubahan terakhir:

| Suite / Tool | Cakupan | Hasil Terobservasi |
| --- | --- | --- |
| Backend `pytest -v` | Unit + Integration + Reliability (`tests/test_attendance_reliability.py`) | `93 passed in 62.88s` |
| Backend `ruff check .` | Lint Python seluruh backend | Lulus (`exit 0`) |
| Frontend `node --test tests/frontend_helpers.test.mjs` | Helper waktu, reason messages, API error, & `scanDiagnostics` | `4 pass / 0 fail` |
| Frontend `npx tsc --noEmit` | Typecheck TypeScript seluruh `frontend/` | Lulus (`exit 0`) |
| Frontend `npx expo lint` | ESLint Expo seluruh `frontend/src` | Lulus (`exit 0`) |
| Live Uvicorn Probe (`timeout_keep_alive=5`) | S1–S6 (idle, 60f, 150f, concurrent `/health`, 3x repeat, 6s keep-alive gap, abort+recovery) | Lulus (`exit 0`) |

---

## 7. Risiko Tersisa

1. **Proses Backend Lama Masih Berjalan:** Proses Uvicorn yang sudah berjalan sebelumnya (jika belum di-restart setelah patch) masih menjalankan kode lama di memori sampai server direstart.
2. **Stabilitas Wi-Fi Fisik `SM-A125F` & Expo Go:** Pemutusan TCP level OS/Wi-Fi pada Galaxy A12 atau thermal throttling laptop saat evaluasi beruntun tetap perlu divalidasi langsung di perangkat fisik.
3. **Konkurensi Multi-Kiosk pada 1 Worker:** Lock pada YOLOv8, FaceLandmarker, dan FaceNet mencegah race condition, namun juga menserialisasi inferensi paralel apabila lebih dari satu kiosk mengirim video tepat bersamaan.

---

## 8. Langkah Uji Ulang di Samsung Galaxy A12

1. **Restart Server Backend** di laptop agar kode baru aktif:
   Hentikan proses `uvicorn` yang lama, lalu jalankan ulang di `backend/` dengan venv proyek (`uvicorn app.main:app --host 0.0.0.0 --port 8000`).
2. **Reload Bundle Frontend** dengan cache bersih di `frontend/`:
   Jalankan `npx expo start -c`, lalu muat ulang aplikasi di Samsung Galaxy A12.
3. **Jalankan 10x Scan Beruntun** (campuran `blink` dan `turn`, masing-masing tunggu fase `preparing` `3s` + `recording` `5s`):
   - Pastikan seluruh 10 percobaan mengembalikan hasil HTTP dari backend (diterima atau ditolak secara eksplisit oleh aturan verifikasi, bukan `Koneksi ke server terputus`).
   - Jika muncul kegagalan jaringan, catat tag `[scan-...]` yang tampil di layar/console FE lalu cocokkan dengan baris `[req=scan-...]` di log backend untuk melihat tahap terakhir yang tercapai.
