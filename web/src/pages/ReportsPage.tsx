import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { apiRequest, downloadAuthenticatedCsv } from '@/api/client';
import type { DailyReportItem, MonthlyReportItem } from '@/api/types';
import { classificationLabel, formatIsoTimeWib, formatMinutes, getCurrentWibMonth } from '@/lib/format';

export function ReportsPage() {
  const [month, setMonth] = useState(getCurrentWibMonth);
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const { data: monthly = [], isLoading: loadingMonthly } = useQuery({
    queryKey: ['reports-monthly', month],
    queryFn: () => apiRequest<MonthlyReportItem[]>(`/reports/monthly?month=${encodeURIComponent(month)}`),
  });

  const dailyParams = new URLSearchParams({ month });
  if (selectedEmpId) dailyParams.set('employee_id', selectedEmpId);
  const { data: daily = [] } = useQuery({
    queryKey: ['reports-daily', month, selectedEmpId],
    queryFn: () => apiRequest<DailyReportItem[]>(`/reports/attendance?${dailyParams.toString()}`),
  });

  const handleExport = async () => {
    setExportError(null);
    setExporting(true);
    try {
      const params = new URLSearchParams({ month, include_classification: 'true' });
      if (selectedEmpId) params.set('employee_id', selectedEmpId);
      await downloadAuthenticatedCsv(`/reports/export.csv?${params.toString()}`, `rekap_${month}.csv`);
    } catch {
      setExportError('Gagal mengunduh CSV laporan.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Laporan Kehadiran Bulanan</h1>
          <p className="page-subtitle">Rekap hadir, tepat waktu, terlambat (&gt;08:00), pulang cepat (&lt;15:30), dan ekspor CSV.</p>
        </div>
        <div className="toolbar-group">
          <input type="month" className="input" aria-label="Pilih bulan" value={month} onChange={(e) => setMonth(e.target.value)} />
          <button type="button" className="btn btn-primary" disabled={exporting} onClick={() => void handleExport()}>
            <Download size={16} />
            {exporting ? 'Mengunduh…' : 'Ekspor CSV'}
          </button>
        </div>
      </div>

      {exportError && <div className="alert-error">{exportError}</div>}

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Ringkasan Bulanan ({month})</h2>
          {selectedEmpId && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedEmpId('')}>
              Tampilkan Semua
            </button>
          )}
        </div>
        <div className="table-wrap">
          {loadingMonthly ? (
            <div className="empty-state">Memuat laporan bulanan…</div>
          ) : monthly.length === 0 ? (
            <div className="empty-state">Belum ada karyawan pada periode ini.</div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Nama</th>
                  <th>Hadir</th>
                  <th>Pulang</th>
                  <th>Tepat Waktu</th>
                  <th>Terlambat</th>
                  <th>Pulang Cepat</th>
                  <th>Total Kerja</th>
                </tr>
              </thead>
              <tbody>
                {monthly.map((m) => (
                  <tr
                    key={m.employee_id}
                    style={{ cursor: 'pointer', background: selectedEmpId === String(m.employee_id) ? 'var(--accent-soft)' : undefined }}
                    onClick={() => setSelectedEmpId(String(m.employee_id))}
                  >
                    <td className="tabular">{m.employee_code || '—'}</td>
                    <td style={{ fontWeight: 600 }}>{m.full_name}</td>
                    <td className="tabular">{m.days_present} hari</td>
                    <td className="tabular">{m.days_with_checkout} hari</td>
                    <td className="tabular"><span className="badge badge-success">{m.on_time_count}</span></td>
                    <td className="tabular"><span className="badge badge-danger">{m.late_count}</span></td>
                    <td className="tabular"><span className="badge badge-warning">{m.early_departure_count}</span></td>
                    <td className="tabular">{formatMinutes(m.total_work_minutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Detail Harian ({month})</h2>
        </div>
        <div className="table-wrap">
          {daily.length === 0 ? (
            <div className="empty-state">Tidak ada catatan harian pada bulan ini.</div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Nama</th>
                  <th>Masuk</th>
                  <th>Status Masuk</th>
                  <th>Pulang</th>
                  <th>Status Pulang</th>
                  <th>Durasi</th>
                </tr>
              </thead>
              <tbody>
                {daily.map((d) => {
                  const inCls = classificationLabel(d.check_in_status);
                  const outCls = classificationLabel(d.check_out_status);
                  return (
                    <tr key={`${d.employee_id}-${d.work_date}`}>
                      <td className="tabular">{d.work_date}</td>
                      <td style={{ fontWeight: 600 }}>{d.full_name}</td>
                      <td className="tabular">{formatIsoTimeWib(d.check_in_at)}</td>
                      <td><span className={`badge badge-${inCls.tone}`}>{inCls.text}</span></td>
                      <td className="tabular">{formatIsoTimeWib(d.check_out_at)}</td>
                      <td><span className={`badge badge-${outCls.tone}`}>{outCls.text}</span></td>
                      <td className="tabular">{formatMinutes(d.duration_minutes)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}
