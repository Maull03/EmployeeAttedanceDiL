# QA Execution Handover — Employee Attendance Web Workstation

**Instansi:** PT Hadi Scada Inovasindo  
**Tanggal Eksekusi:** 27 Desember 2026 (Re-verifikasi: 2 Januari 2027, WIB / `Asia/Jakarta`)  
**Branch Git:** `chore/final-project-handover`  
**Keputusan Rilis:** **`NO-GO (DRY-RUN)`** (`FACE_VERIFICATION_RELEASE_APPROVED=false`)

## 1. Ringkasan Hasil Pengujian (105 Item Resmi)

| Kelompok Pengujian | Total | PASS | FAIL | BLOCKED | Eksklusi Teknis | Catatan |
|---|---:|---:|---:|---:|---:|---|
| Black Box Testing (Modul A–H) | 47 | 29 | 0 | 18 | — | E2E Chrome 159 nyata + API + DB uji terisolasi; Edge 159 smoke OK |
| White Box — Verifikasi Kiosk (`WB-K01`–`K08`) | 8 | 8 | 0 | 0 | — | Basis Path terverifikasi (`WB-K08` diuji in-memory via monkeypatch) |
| White Box — Jadwal WIB (`WB-W01`–`W04`) | 4 | 4 | 0 | 0 | — | Batas `08:00:00`/`08:00:01` & `15:29:59`/`15:30:00` akurat |
| White Box — Audit Keamanan (`WB-S01`–`S06`) | 6 | 6 | 0 | 0 | — | JWT, cookie `HttpOnly`, single-worker, soft delete, tmp cleanup, CSV |
| Evaluasi Biometrik (`BIO-01`–`BIO-40`) | 40 | 0 | 0 | 40 | 0 | Menunggu subjek fisik, media cetak/layar, & `Logi C270` |
| **TOTAL** | **105** | **47** | **0** | **58** | **0** | **0 FAIL; tidak ada hasil fiktif** |

## 2. Suite Otomatis Tambahan (Lulus)

- **Backend (`backend/`):** `ruff check .` exit `0`; `pytest -v` **105 passed, 0 failed** (`45.38s`).
- **Frontend (`web/`):** `typecheck` exit `0`; `lint` exit `0`; `vitest run` **6 files, 26 tests passed**; `vite build` exit `0` (`dist/assets/index-Cox9FmpM.js`, 0 kebocoran secret).
- **Cross-Browser Smoke:** Microsoft Edge `159.0.4402.55` & Google Chrome `159.0.8154.110` memuat workstation lokal dan terhubung ke FastAPI.

## 3. Lingkungan Eksekusi Terukur

- **Perangkat:** Axioo Mybook Hype 5 AMD X6 — AMD Ryzen 5 6600H (6C/12T), RAM `13.75 GB` usable, Disk `D:` `132.64 / 300.25 GB` bebas.
- **OS:** Microsoft Windows 11 Pro `10.0.26300 Build 26300`.
- **Kamera PnP OS:** `USB Camera` (`Status=OK`, terintegrasi), `Sony Camera (Imaging Edge)` (`Status=OK`, virtual), **`Logi C270 HD WebCam` (`Status=Unknown`, belum terhubung fisik)**.

## 4. Artefak & Integritas Data

- Dokumen resmi terisi (21 halaman, layout terverifikasi Word COM + PyMuPDF): [Dokumen_Pengujian_QA_Sistem_Absensi_PT_Hadi_Scada_Inovasindo_.docx](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/Dokumen_Pengujian_QA_Sistem_Absensi_PT_Hadi_Scada_Inovasindo_.docx)
- Template asli (tidak diubah byte-for-byte): [Dokumen_Pengujian_QA_Sistem_Absensi_PT_Hadi_Scada_Inovasindo.docx](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/Dokumen_Pengujian_QA_Sistem_Absensi_PT_Hadi_Scada_Inovasindo.docx)
- Artefak mesin:
  - [execution_summary.json](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/artifacts/qa/execution_summary.json)
  - [test_execution.log](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/artifacts/qa/test_execution.log)
  - [black_box_results.csv](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/artifacts/qa/black_box_results.csv)
  - [white_box_results.csv](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/artifacts/qa/white_box_results.csv)
  - [biometric_results.csv](file:///d:/Coding/Project%20KP/EmployeeAttedanceDiL/artifacts/qa/biometric_results.csv)
  - Bukti tangkapan layar & sampel CSV non-sensitif di `artifacts/qa/evidence/` (di-gitignore).

### Verifikasi Hash SHA-256 (Tidak Berubah)

- `Dokumen_Pengujian_QA_Sistem_Absensi_PT_Hadi_Scada_Inovasindo.docx`: `0A7BC29E9FF8C0E6F25CD2E15ECCA26EB5DDDFC2BD0ED5326C8EDDC8E8957265`
- `backend/data/app.db`: `9726FE31851B256B8B6C4B56C0B6BB720E1C7D8A9C996CD56E937B642E60CB84`
- `backend/data/face_accept_repro.db`: `FDEE99C20FBD34F7888F5FA2D4E018E9E8797E804734E146C3F6E4DD7711363D`

## 5. Status Defect / Bug Log

| ID | Ref. | Severity / Prio | Status | Ringkasan |
|---|---|---|---|---|
| `BUG-01` | `BB-45` | Medium / P2 | **FIXED (Terverifikasi 27/12/2026)** | Pemetaan JSON `EvaluationPage.tsx` cocok dengan API & CSV pada uji live Chrome (`SS_BB-45.png`). |
| `BUG-02` | `BB-38`, S4 | **High (Blocker) / P1** | **OPEN (Dry-Run)** | `FACE_VERIFICATION_RELEASE_APPROVED=false`; bukti pilot awal `unk_01` (`dist=0,8931`, `top2=0,9590`, `consistency=0,9284`, 1 capture unik) lolos terhadap `FACE_MATCH_THRESHOLD=1,0`. |
| `BUG-03` | `BB-11`, Bio | Medium / P2 | **PENDING (BLOCKED)** | `Logi C270 HD WebCam` berstatus `Unknown` (belum terhubung fisik). |
| `BUG-04` | `BB-24` | Low / P3 | **FIXED (Terverifikasi 02/01/2027)** | Modal konfirmasi (`role="dialog"`) ditambahkan sebelum `DELETE /employees/{id}/face`; terverifikasi `faceRegistration.test.tsx` & live Chrome (`SS_BB-24_modal.png`, `SS_BB-24.png`). |
| `BUG-05` | `BB-38` | Low / P3 | OPEN (Info / Sengaja) | `SHOW_RELEASE_GATE_BANNERS=false` menyembunyikan banner peringatan atas; back-end tetap menolak `dry_run=false` dengan HTTP `403 RELEASE_GATE_LOCKED`. |
| `BUG-06` | `WB-K07/K08`, `BB-42` | Low / P3 | OPEN (Info Dok.) | Urutan fail-fast di `attendance.py` (release gate baris 414, `dry_run` baris 610 sebelum anti-duplikasi baris 646) lebih ketat dari Gambar 3.1; durasi `07:52:14–15:36:02` = `463m` (`7j 43m`, integer floor). |

## 6. Sisa Pengujian Fisik untuk Tim IT PT Hadi Scada Inovasindo

1. Sambungkan unit fisik **Logitech C270 HD WebCam** pada PC workstation kantor dan jalankan `.\start-workstation.ps1`.
2. Selesaikan 18 kasus Black Box yang masih `BLOCKED`:
   - Kamera & UI: `BB-11`, `BB-18`–`BB-23`, `BB-26`–`BB-28`, `BB-31`, `BB-39`.
   - Biometrik langsung: `BB-32`, `BB-33`, `BB-38`.
   - Mode rilis penuh (hanya setelah kalibrasi selesai): `BB-34`, `BB-35`, `BB-36`.
3. Laksanakan 40 percobaan terkontrol `BIO-01`–`BIO-40` menggunakan 4 subjek terdaftar (`SUB-01`–`SUB-04`), 2 impostor asli (`IMP-01`, `IMP-02`), foto cetak 4R/A4 (`S2`), media layar sekunder (`S3`), serta variasi jarak (`50/70/100 cm`) dan cahaya (`terang/redup`).
4. Catat setiap kegagalan non-biometrik di Tabel 4.3 (`EX-01`–`EX-06`) tanpa mencampurkannya ke penyebut `FAR/FRR/ARR`.
5. Kalibrasi ulang `FACE_MATCH_THRESHOLD` berdasarkan distribusi jarak `S1` vs `S4`, tutup `BUG-02` dan `BUG-03`, lalu lengkapi tanda tangan basah pada Bagian 6.4 sebelum mengubah `FACE_VERIFICATION_RELEASE_APPROVED=true`.
