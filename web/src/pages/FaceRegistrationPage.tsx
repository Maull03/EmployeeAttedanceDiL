import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, CheckCircle2, RotateCcw, Trash2, Upload, X, XCircle } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { apiRequest, ApiClientError } from '@/api/client';
import type { Employee, FaceInfoResponse, FaceResultItem, RegisterFaceResponse } from '@/api/types';
import { useWorkstationCamera } from '@/features/camera/useWorkstationCamera';
import { FACE_REASON_LABEL } from '@/lib/format';

export const POSE_STEPS = [
  { key: 'front', label: 'Depan', hint: 'Lihat lurus ke kamera' },
  { key: 'left', label: 'Sedikit ke kiri', hint: 'Toleh sedikit ke kiri (±15°)' },
  { key: 'right', label: 'Sedikit ke kanan', hint: 'Toleh sedikit ke kanan (±15°)' },
  { key: 'up', label: 'Sedikit ke atas', hint: 'Angkat dagu sedikit ke atas' },
  { key: 'down', label: 'Sedikit ke bawah', hint: 'Tundukkan kepala sedikit ke bawah' },
] as const;

interface CapturedPose {
  blob: Blob;
  previewUrl: string;
  hashHex: string;
}

export function FaceRegistrationPage() {
  const { id } = useParams<{ id?: string }>();
  const queryClient = useQueryClient();
  const camera = useWorkstationCamera(true);

  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(id ?? '');
  const [activePoseIdx, setActivePoseIdx] = useState(0);
  const [captures, setCaptures] = useState<Record<string, CapturedPose>>({});
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  const [validationResults, setValidationResults] = useState<FaceResultItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingEmbeddings, setDeletingEmbeddings] = useState(false);

  const { data: employees = [] } = useQuery({
    queryKey: ['employees-all'],
    queryFn: () => apiRequest<Employee[]>('/employees?active=true'),
  });

  useEffect(() => {
    if (id) setSelectedEmployeeId(id);
  }, [id]);

  const { data: faceInfo, refetch: refetchFaceInfo } = useQuery({
    queryKey: ['face-info', selectedEmployeeId],
    queryFn: () => apiRequest<FaceInfoResponse>(`/employees/${selectedEmployeeId}/face`),
    enabled: Boolean(selectedEmployeeId),
  });

  useEffect(() => {
    return () => {
      Object.values(captures).forEach((cap) => URL.revokeObjectURL(cap.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentPose = POSE_STEPS[activePoseIdx];
  const capturedCount = POSE_STEPS.filter((p) => Boolean(captures[p.key])).length;

  const handleCapture = async () => {
    setUploadError(null);
    setUploadMessage(null);
    const frame = await camera.captureJpegFrame(0.92);
    if (!frame) {
      setUploadError('Kamera belum siap menghasilkan gambar. Pastikan preview aktif.');
      return;
    }

    // Prevent uploading identical frame as two different poses
    const duplicate = Object.entries(captures).find(
      ([poseKey, item]) => poseKey !== currentPose.key && item.hashHex === frame.hashHex,
    );
    if (duplicate) {
      setUploadError(
        `Gambar identik dengan pose "${POSE_STEPS.find((p) => p.key === duplicate[0])?.label ?? duplicate[0]}". Ubah posisi wajah lalu ambil ulang.`,
      );
      return;
    }

    setCaptures((prev) => {
      const old = prev[currentPose.key];
      if (old) URL.revokeObjectURL(old.previewUrl);
      return {
        ...prev,
        [currentPose.key]: {
          blob: frame.blob,
          previewUrl: URL.createObjectURL(frame.blob),
          hashHex: frame.hashHex,
        },
      };
    });

    if (activePoseIdx < POSE_STEPS.length - 1) {
      setActivePoseIdx(activePoseIdx + 1);
    }
  };

  const handleRetake = (poseKey: string, idx: number) => {
    setCaptures((prev) => {
      const copy = { ...prev };
      if (copy[poseKey]) {
        URL.revokeObjectURL(copy[poseKey].previewUrl);
        delete copy[poseKey];
      }
      return copy;
    });
    setActivePoseIdx(idx);
    setValidationResults([]);
  };

  const handleUpload = async () => {
    if (!selectedEmployeeId) {
      setUploadError('Pilih karyawan terlebih dahulu.');
      return;
    }
    if (capturedCount < POSE_STEPS.length) {
      setUploadError('Lengkapi seluruh 5 pose wajah sebelum mengunggah.');
      return;
    }

    setUploading(true);
    setUploadError(null);
    setUploadMessage(null);
    setValidationResults([]);

    try {
      const formData = new FormData();
      for (const pose of POSE_STEPS) {
        const cap = captures[pose.key];
        formData.append('images', cap.blob, `${pose.key}.jpg`);
        formData.append('poses', pose.label);
      }
      formData.append('replace', 'true');

      const res = await apiRequest<RegisterFaceResponse>(`/employees/${selectedEmployeeId}/face`, {
        method: 'POST',
        body: formData,
      });
      setValidationResults(res.results);
      if (res.registered) {
        setUploadMessage(`Registrasi wajah berhasil (${res.valid_count}/5 pose valid tersimpan).`);
        void refetchFaceInfo();
        void queryClient.invalidateQueries({ queryKey: ['employees'] });
        void queryClient.invalidateQueries({ queryKey: ['employees-all'] });
      } else {
        setUploadError(
          `Registrasi belum disimpan. Hanya ${res.valid_count}/5 pose valid. Ambil ulang pose yang gagal.`,
        );
      }
    } catch (err) {
      setUploadError(err instanceof ApiClientError ? err.message : 'Gagal mengunggah gambar wajah.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteEmbeddings = async () => {
    if (!selectedEmployeeId) return;
    setDeletingEmbeddings(true);
    setUploadError(null);
    setUploadMessage(null);
    try {
      await apiRequest<{ ok: boolean }>(`/employees/${selectedEmployeeId}/face`, { method: 'DELETE' });
      setConfirmDeleteOpen(false);
      setUploadMessage('Seluruh embedding wajah karyawan telah dihapus.');
      void refetchFaceInfo();
      void queryClient.invalidateQueries({ queryKey: ['employees'] });
      void queryClient.invalidateQueries({ queryKey: ['employees-all'] });
    } catch (err) {
      setConfirmDeleteOpen(false);
      setUploadError(err instanceof ApiClientError ? err.message : 'Gagal menghapus data wajah.');
    } finally {
      setDeletingEmbeddings(false);
    }
  };

  const selectedEmployee = employees.find((emp) => String(emp.id) === selectedEmployeeId) ?? null;

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Registrasi Wajah 5 Pose</h1>
          <p className="page-subtitle">Ambil 5 gambar JPEG berbeda (depan, kiri, kanan, atas, bawah) melalui webcam.</p>
        </div>
        <div className="toolbar-group">
          <select
            aria-label="Pilih karyawan"
            className="select"
            value={selectedEmployeeId}
            onChange={(e) => {
              setSelectedEmployeeId(e.target.value);
              setValidationResults([]);
              setUploadMessage(null);
              setUploadError(null);
            }}
          >
            <option value="">-- Pilih Karyawan Aktif --</option>
            {employees.map((emp) => (
              <option key={emp.id} value={String(emp.id)}>
                {emp.employee_code} — {emp.full_name}
              </option>
            ))}
          </select>
          {selectedEmployeeId && faceInfo && faceInfo.count > 0 && (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={deletingEmbeddings}
              onClick={() => setConfirmDeleteOpen(true)}
            >
              <Trash2 size={14} />
              Hapus ({faceInfo.count})
            </button>
          )}
        </div>
      </div>

      {uploadError && <div className="alert-error" role="alert">{uploadError}</div>}
      {uploadMessage && <div className="alert-success" role="status">{uploadMessage}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(300px, 1fr)', gap: 20 }}>
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Pose Aktif: {currentPose.label}</h2>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{currentPose.hint}</div>
            </div>
            <span className={`badge ${camera.isLogitech ? 'badge-success' : 'badge-neutral'}`}>
              {camera.status === 'ready'
                ? `${camera.selectedDevice?.label || 'Kamera Aktif'}${camera.isLogitech ? ' (Logitech)' : ''}`
                : `Status: ${camera.status}`}
            </span>
          </div>
          <div style={{ position: 'relative', background: '#070d13', aspectRatio: '4 / 3', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <video ref={camera.videoRef} autoPlay playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }} />
            {(camera.status === 'prompt_needed' || camera.status === 'permission_denied' || camera.status === 'unavailable' || camera.status === 'busy' || camera.status === 'idle') && (
              <div className="kiosk-overlay-prompt">
                <Camera size={32} color="#6ac4b7" />
                <div style={{ color: '#fff', fontSize: 14, maxWidth: 360 }}>
                  {camera.errorMessage ?? 'Aktifkan kamera webcam untuk mulai mengambil 5 pose wajah.'}
                </div>
                <button type="button" className="btn btn-primary" onClick={() => void camera.activateCamera()}>
                  {camera.status === 'permission_denied' ? 'Coba Lagi' : 'Aktifkan Kamera'}
                </button>
              </div>
            )}
          </div>
          <div className="card-body" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Progress: <strong className="tabular">{capturedCount}/5</strong> pose terambil
            </span>
            <button
              type="button"
              className="btn btn-primary"
              disabled={camera.status !== 'ready'}
              onClick={() => void handleCapture()}
            >
              <Camera size={16} />
              Ambil Pose “{currentPose.label}”
            </button>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Status Pendaftaran & Upload</h2>
            {faceInfo && (
              <span className={`badge ${faceInfo.count > 0 ? 'badge-success' : 'badge-warning'}`}>
                Tersimpan: {faceInfo.count}
              </span>
            )}
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Pastikan pencahayaan merata, wajah memenuhi bingkai, dan setiap pose diambil ulang dengan sudut kepala sesuai instruksi. Sistem menolak gambar identik untuk pose berbeda.
            </p>
            <button
              type="button"
              className="btn btn-primary btn-lg"
              disabled={!selectedEmployeeId || capturedCount < 5 || uploading}
              onClick={() => void handleUpload()}
            >
              <Upload size={16} />
              {uploading ? 'Memvalidasi & Menyimpan…' : 'Unggah & Daftarkan 5 Pose'}
            </button>

            {validationResults.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 700 }}>Hasil Validasi Backend:</div>
                {validationResults.map((res) => (
                  <div
                    key={res.pose}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: res.ok ? 'var(--success-soft)' : 'var(--danger-soft)',
                      fontSize: 13,
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                      {res.ok ? <CheckCircle2 size={15} color="var(--success)" /> : <XCircle size={15} color="var(--danger)" />}
                      {res.pose}
                    </span>
                    <span style={{ color: res.ok ? 'var(--success)' : 'var(--danger)' }}>
                      {res.ok ? 'Valid' : FACE_REASON_LABEL[res.reason ?? ''] ?? res.reason}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="pose-grid">
        {POSE_STEPS.map((pose, idx) => {
          const cap = captures[pose.key];
          return (
            <div key={pose.key} className={`pose-card${idx === activePoseIdx ? ' active' : ''}`}>
              <div style={{ fontSize: 13, fontWeight: 700 }}>{idx + 1}. {pose.label}</div>
              {cap ? (
                <img src={cap.previewUrl} alt={`Pose ${pose.label}`} className="pose-thumb" style={{ transform: 'scaleX(-1)' }} />
              ) : (
                <div className="pose-thumb">Belum diambil</div>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => (cap ? handleRetake(pose.key, idx) : setActivePoseIdx(idx))}
              >
                <RotateCcw size={13} />
                {cap ? 'Ambil Ulang' : 'Pilih Pose'}
              </button>
            </div>
          );
        })}
      </div>

      {confirmDeleteOpen && selectedEmployee && faceInfo && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-face-title"
        >
          <div className="modal-card">
            <div className="card-header">
              <h2 className="card-title" id="confirm-delete-face-title">
                Hapus Data Wajah Karyawan?
              </h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-label="Tutup dialog"
                onClick={() => setConfirmDeleteOpen(false)}
                disabled={deletingEmbeddings}
              >
                <X size={15} />
              </button>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
                Anda akan menghapus seluruh <strong>{faceInfo.count} sampel wajah</strong> milik{' '}
                <strong>
                  {selectedEmployee.full_name} ({selectedEmployee.employee_code})
                </strong>
                . Karyawan tidak dapat dikenali di Kiosk sampai wajah didaftarkan ulang.
              </p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setConfirmDeleteOpen(false)}
                  disabled={deletingEmbeddings}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={deletingEmbeddings}
                  onClick={() => void handleDeleteEmbeddings()}
                >
                  <Trash2 size={14} />
                  {deletingEmbeddings ? 'Menghapus…' : 'Ya, Hapus Data Wajah'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
