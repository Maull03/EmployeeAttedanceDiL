import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, Pencil, Plus, Power, Search, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest, ApiClientError } from '@/api/client';
import type { Employee } from '@/api/types';

type ActiveFilter = 'all' | 'active' | 'inactive';

export function EmployeesPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ActiveFilter>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [code, setCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [position, setPosition] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const queryParams = new URLSearchParams();
  if (search.trim()) queryParams.set('search', search.trim());
  if (filter === 'active') queryParams.set('active', 'true');
  if (filter === 'inactive') queryParams.set('active', 'false');
  const qs = queryParams.toString();

  const { data: employees = [], isLoading, error } = useQuery({
    queryKey: ['employees', filter, search.trim()],
    queryFn: () => apiRequest<Employee[]>(`/employees${qs ? `?${qs}` : ''}`),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['employees'] });
    void queryClient.invalidateQueries({ queryKey: ['employees-all'] });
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
          }),
        });
      }
      return apiRequest<Employee>('/employees', {
        method: 'POST',
        body: JSON.stringify({
          employee_code: code.trim(),
          full_name: fullName.trim(),
          position: position.trim(),
        }),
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

  const openCreate = () => {
    setEditing(null);
    setCode('');
    setFullName('');
    setPosition('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (emp: Employee) => {
    setEditing(emp);
    setCode(emp.employee_code);
    setFullName(emp.full_name);
    setPosition(emp.position);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!code.trim() || !fullName.trim()) {
      setFormError('Kode karyawan dan nama lengkap wajib diisi.');
      return;
    }
    saveMutation.mutate();
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Manajemen Karyawan</h1>
          <p className="page-subtitle">Kelola data karyawan, status aktif, dan pendaftaran wajah 5 pose.</p>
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
                    <td style={{ fontWeight: 600 }}>{emp.full_name}</td>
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
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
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
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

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
                <label htmlFor="emp-code">Kode Karyawan</label>
                <input
                  id="emp-code"
                  className="input"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Contoh: EMP001"
                />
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
    </>
  );
}
