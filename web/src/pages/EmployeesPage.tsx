import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, Eye, Pencil, Plus, Power, Search, Trash2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest, ApiClientError } from '@/api/client';
import type { Employee, FaceInfoResponse, NextEmployeeCodeResponse } from '@/api/types';
import { formatIsoDateTimeWib } from '@/lib/format';

type ActiveFilter = 'all' | 'active' | 'inactive';

const POSE_LABELS: Record<string, string> = {
  front: 'Depan',
  left: 'Kiri',
  right: 'Kanan',
  up: 'Atas',
  down: 'Bawah',
};

export function EmployeesPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ActiveFilter>('all');

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [useAutoCode, setUseAutoCode] = useState(true);
  const [code, setCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [position, setPosition] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  // Detail & Permanent Delete modals
  const [detailEmp, setDetailEmp] = useState<Employee | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const queryParams = new URLSearchParams();
  if (search.trim()) queryParams.set('search', search.trim());
  if (filter === 'active') queryParams.set('active', 'true');
  if (filter === 'inactive') queryParams.set('active', 'false');
  const qs = queryParams.toString();

  const { data: employees = [], isLoading, error } = useQuery({
    queryKey: ['employees', filter, search.trim()],
    queryFn: () => apiRequest<Employee[]>(`/employees${qs ? `?${qs}` : ''}`),
  });

  const { data: nextCodeData, isFetching: loadingNextCode } = useQuery({
    queryKey: ['next-employee-code'],
    queryFn: () => apiRequest<NextEmployeeCodeResponse>('/employees/next-code'),
    enabled: modalOpen && !editing,
    staleTime: 0,
  });

  const { data: detailFaceInfo, isLoading: loadingDetailFace } = useQuery({
    queryKey: ['employee-face-info', detailEmp?.id],
    queryFn: () => apiRequest<FaceInfoResponse>(`/employees/${detailEmp!.id}/face`),
    enabled: detailEmp !== null,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['employees'] });
    void queryClient.invalidateQueries({ queryKey: ['employees-all'] });
    void queryClient.invalidateQueries({ queryKey: ['next-employee-code'] });
    void queryClient.invalidateQueries({ queryKey: ['today-attendance'] });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editing) {
        return apiRequest<Employee>(`/employees/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            employee_code: code.trim(),
            full_name: fullName.trim(),
            position: position.trim(),
            is_active: isActive,
          }),
        });
      }
      const payload: {
        employee_code?: string;
        full_name: string;
        position: string;
      } = {
        full_name: fullName.trim(),
        position: position.trim(),
      };
      if (!useAutoCode && code.trim()) {
        payload.employee_code = code.trim();
      }
      return apiRequest<Employee>('/employees', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      invalidate();
      setModalOpen(false);
    },
    onError: (err) => {
      setFormError(err instanceof ApiClientError ? err.message : 'Gagal menyimpan karyawan.');
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (emp: Employee) =>
      emp.is_active
        ? apiRequest<Employee>(`/employees/${emp.id}`, { method: 'DELETE' })
        : apiRequest<Employee>(`/employees/${emp.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ is_active: true }),
          }),
    onSuccess: invalidate,
  });

  const permanentDeleteMutation = useMutation({
    mutationFn: (emp: Employee) =>
      apiRequest<Employee>(`/employees/${emp.id}?permanent=true`, { method: 'DELETE' }),
    onSuccess: (_data, deleted) => {
      invalidate();
      if (detailEmp?.id === deleted.id) setDetailEmp(null);
      setDeleteTarget(null);
      setDeleteError(null);
    },
    onError: (err) => {
      setDeleteError(
        err instanceof ApiClientError ? err.message : 'Gagal menghapus karyawan secara permanen.',
      );
    },
  });

  const openCreate = () => {
    setEditing(null);
    setUseAutoCode(true);
    setCode('');
    setFullName('');
    setPosition('');
    setIsActive(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (emp: Employee) => {
    setEditing(emp);
    setUseAutoCode(false);
    setCode(emp.employee_code);
    setFullName(emp.full_name);
    setPosition(emp.position);
    setIsActive(emp.is_active);
    setFormError(null);
    setDetailEmp(null);
    setModalOpen(true);
  };

  const openPermanentDelete = (emp: Employee) => {
    setDeleteError(null);
    setDeleteTarget(emp);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!fullName.trim()) {
      setFormError('Nama lengkap wajib diisi.');
      return;
    }
    if ((editing || !useAutoCode) && !code.trim()) {
      setFormError('Kode karyawan wajib diisi.');
      return;
    }
    saveMutation.mutate();
  };

  const displayedCode = editing
    ? code
    : useAutoCode
      ? loadingNextCode
        ? 'Memuat…'
        : nextCodeData?.employee_code ?? ''
      : code;

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Manajemen Karyawan</h1>
          <p className="page-subtitle">Kelola data karyawan, ID otomatis, status aktif, dan pendaftaran wajah 5 pose.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Plus size={16} />
          Tambah Karyawan
        </button>
      </div>

      <div className="card">
        <div className="card-header">
          <div className="toolbar" style={{ width: '100%' }}>
            <div className="segmented" role="tablist" aria-label="Filter status karyawan">
              <button type="button" className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>
                Semua
              </button>
              <button type="button" className={filter === 'active' ? 'active' : ''} onClick={() => setFilter('active')}>
                Aktif
              </button>
              <button type="button" className={filter === 'inactive' ? 'active' : ''} onClick={() => setFilter('inactive')}>
                Nonaktif
              </button>
            </div>
            <div style={{ position: 'relative', minWidth: 260 }}>
              <Search size={15} style={{ position: 'absolute', left: 12, top: 13, color: 'var(--text-muted)' }} />
              <input
                className="input"
                style={{ width: '100%', paddingLeft: 36 }}
                placeholder="Cari kode atau nama…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="table-wrap">
          {error ? (
            <div className="empty-state" style={{ color: 'var(--danger)' }}>
              Gagal memuat daftar karyawan.
            </div>
          ) : isLoading ? (
            <div className="empty-state">Memuat data karyawan…</div>
          ) : employees.length === 0 ? (
            <div className="empty-state">Tidak ada karyawan yang cocok dengan filter.</div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Nama Lengkap</th>
                  <th>Jabatan</th>
                  <th>Status</th>
                  <th>Wajah</th>
                  <th style={{ textAlign: 'right' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {employees.map((emp) => (
                  <tr key={emp.id}>
                    <td className="tabular">{emp.employee_code}</td>
                    <td>
                      <button
                        type="button"
                        onClick={() => setDetailEmp(emp)}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          color: 'var(--text-primary)',
                          fontWeight: 600,
                          fontSize: 'inherit',
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        {emp.full_name}
                      </button>
                    </td>
                    <td>{emp.position || '—'}</td>
                    <td>
                      <span className={`badge ${emp.is_active ? 'badge-success' : 'badge-neutral'}`}>
                        {emp.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${emp.face_registered ? 'badge-info' : 'badge-warning'}`}>
                        {emp.face_registered ? `${emp.face_samples} sampel terdaftar` : 'Belum terdaftar'}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setDetailEmp(emp)}
                          title="Lihat detail karyawan"
                        >
                          <Eye size={14} />
                          Detail
                        </button>
                        <Link to={`/admin/employees/${emp.id}/face`} className="btn btn-secondary btn-sm">
                          <Camera size={14} />
                          Wajah
                        </Link>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(emp)}>
                          <Pencil size={14} />
                          Edit
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${emp.is_active ? 'btn-danger' : 'btn-secondary'}`}
                          onClick={() => toggleActiveMutation.mutate(emp)}
                          disabled={toggleActiveMutation.isPending}
                        >
                          <Power size={14} />
                          {emp.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => openPermanentDelete(emp)}
                          title="Hapus permanen"
                        >
                          <Trash2 size={14} />
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="emp-modal-title">
          <div className="modal-card">
            <div className="card-header">
              <h2 className="card-title" id="emp-modal-title">
                {editing ? 'Edit Karyawan' : 'Tambah Karyawan Baru'}
              </h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setModalOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {formError && <div className="alert-error">{formError}</div>}
              <div className="field">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <label htmlFor="emp-code">Kode Karyawan</label>
                  {!editing && (
                    <label
                      htmlFor="emp-auto-code"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: 12,
                        fontWeight: 600,
                        color: 'var(--text-secondary)',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        id="emp-auto-code"
                        type="checkbox"
                        checked={useAutoCode}
                        onChange={(e) => setUseAutoCode(e.target.checked)}
                      />
                      ID otomatis
                    </label>
                  )}
                </div>
                <input
                  id="emp-code"
                  className="input tabular"
                  value={displayedCode}
                  readOnly={!editing && useAutoCode}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Contoh: EMP001"
                  style={
                    !editing && useAutoCode
                      ? { background: 'var(--bg-subtle)', color: 'var(--text-secondary)' }
                      : undefined
                  }
                />
                {!editing && useAutoCode && (
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Format otomatis mengikuti ID terakhir (contoh: EMP001, EMP002, …)
                  </span>
                )}
              </div>
              <div className="field">
                <label htmlFor="emp-name">Nama Lengkap</label>
                <input
                  id="emp-name"
                  className="input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nama sesuai identitas"
                />
              </div>
              <div className="field">
                <label htmlFor="emp-pos">Jabatan (opsional)</label>
                <input
                  id="emp-pos"
                  className="input"
                  value={position}
                  onChange={(e) => setPosition(e.target.value)}
                  placeholder="Contoh: Engineer"
                />
              </div>
              {editing && (
                <label
                  htmlFor="emp-active"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 13,
                    fontWeight: 600,
                    color: 'var(--text-secondary)',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    id="emp-active"
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                  />
                  Status Aktif
                </label>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? 'Menyimpan…' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {detailEmp && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="emp-detail-title">
          <div className="modal-card">
            <div className="card-header">
              <h2 className="card-title" id="emp-detail-title">Detail Karyawan</h2>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDetailEmp(null)}>
                <X size={15} />
              </button>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', rowGap: 8, fontSize: 14 }}>
                <span style={{ color: 'var(--text-muted)' }}>Kode Karyawan</span>
                <strong className="tabular">{detailEmp.employee_code}</strong>
                <span style={{ color: 'var(--text-muted)' }}>Nama Lengkap</span>
                <strong>{detailEmp.full_name}</strong>
                <span style={{ color: 'var(--text-muted)' }}>Jabatan</span>
                <span>{detailEmp.position || '—'}</span>
                <span style={{ color: 'var(--text-muted)' }}>Status</span>
                <span>
                  <span className={`badge ${detailEmp.is_active ? 'badge-success' : 'badge-neutral'}`}>
                    {detailEmp.is_active ? 'Aktif' : 'Nonaktif'}
                  </span>
                </span>
                <span style={{ color: 'var(--text-muted)' }}>Dibuat</span>
                <span className="tabular">{formatIsoDateTimeWib(detailEmp.created_at)}</span>
                <span style={{ color: 'var(--text-muted)' }}>Diperbarui</span>
                <span className="tabular">{formatIsoDateTimeWib(detailEmp.updated_at)}</span>
              </div>

              <div
                style={{
                  borderTop: '1px solid var(--border)',
                  paddingTop: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Data Wajah Terdaftar
                </div>
                {loadingDetailFace ? (
                  <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Memuat info wajah…</div>
                ) : detailFaceInfo && detailFaceInfo.count > 0 ? (
                  <>
                    <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                      <strong>{detailFaceInfo.count}</strong> sampel · Diperbarui {formatIsoDateTimeWib(detailFaceInfo.updated_at)}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {detailFaceInfo.poses.map((pose, idx) => (
                        <span key={`${pose}-${idx}`} className="badge badge-info">
                          {POSE_LABELS[pose] ?? pose}
                        </span>
                      ))}
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                    Belum ada sampel wajah terdaftar.
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                <Link to={`/admin/employees/${detailEmp.id}/face`} className="btn btn-secondary">
                  <Camera size={14} />
                  Registrasi Wajah
                </Link>
                <button type="button" className="btn btn-primary" onClick={() => openEdit(detailEmp)}>
                  <Pencil size={14} />
                  Edit
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Permanent Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="emp-delete-title">
          <div className="modal-card">
            <div className="card-header">
              <h2 className="card-title" id="emp-delete-title">Hapus Karyawan Permanen?</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setDeleteTarget(null)}
                disabled={permanentDeleteMutation.isPending}
              >
                <X size={15} />
              </button>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {deleteError && <div className="alert-error">{deleteError}</div>}
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
                Anda akan menghapus karyawan{' '}
                <strong>
                  {deleteTarget.full_name} ({deleteTarget.employee_code})
                </strong>{' '}
                secara permanen. Tindakan ini tidak dapat dibatalkan dan juga akan menghapus
                data embedding wajah serta riwayat absensi milik karyawan tersebut.
              </p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setDeleteTarget(null)}
                  disabled={permanentDeleteMutation.isPending}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={permanentDeleteMutation.isPending}
                  onClick={() => permanentDeleteMutation.mutate(deleteTarget)}
                >
                  <Trash2 size={14} />
                  {permanentDeleteMutation.isPending ? 'Menghapus…' : 'Hapus Permanen'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
