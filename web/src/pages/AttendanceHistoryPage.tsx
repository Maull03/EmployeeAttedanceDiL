import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/api/client';
import type { DailyReportItem, Employee } from '@/api/types';
import { classificationLabel, formatIsoTimeWib, formatMinutes } from '@/lib/format';

export function AttendanceHistoryPage() {
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [employeeId, setEmployeeId] = useState('');

  const { data: employees = [] } = useQuery({
    queryKey: ['employees-all'],
    queryFn: () => apiRequest<Employee[]>('/employees'),
  });

  const params = new URLSearchParams();
  if (dateFrom) params.set('date_from', dateFrom);
  if (dateTo) params.set('date_to', dateTo);
  if (employeeId) params.set('employee_id', employeeId);
  const qs = params.toString();

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ['attendance-history', dateFrom, dateTo, employeeId],
    queryFn: () => apiRequest<DailyReportItem[]>(`/reports/attendance${qs ? `?${qs}` : ''}`),
  });

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Riwayat Absensi</h1>
          <p className="page-subtitle">Catatan jam masuk/pulang aktual (WIB) beserta klasifikasi jadwal 08:00 &amp; 15:30.</p>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div className="toolbar-group">
            <input type="date" className="input" aria-label="Tanggal mulai" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            <input type="date" className="input" aria-label="Tanggal akhir" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            <select className="select" aria-label="Filter karyawan" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
              <option value="">Semua Karyawan</option>
              {employees.map((e) => (
                <option key={e.id} value={String(e.id)}>{e.employee_code} — {e.full_name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="table-wrap">
          {isLoading ? (
            <div className="empty-state">Memuat riwayat absensi…</div>
          ) : rows.length === 0 ? (
            <div className="empty-state">Belum ada catatan absensi pada filter ini.</div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Kode</th>
                  <th>Nama</th>
                  <th>Jam Masuk</th>
                  <th>Status Masuk</th>
                  <th>Jam Pulang</th>
                  <th>Status Pulang</th>
                  <th>Durasi</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const inCls = classificationLabel(row.check_in_status);
                  const outCls = classificationLabel(row.check_out_status);
                  return (
                    <tr key={`${row.employee_id}-${row.work_date}`}>
                      <td className="tabular">{row.work_date}</td>
                      <td className="tabular">{row.employee_code || '—'}</td>
                      <td style={{ fontWeight: 600 }}>{row.full_name}</td>
                      <td className="tabular">{formatIsoTimeWib(row.check_in_at)}</td>
                      <td><span className={`badge badge-${inCls.tone}`}>{inCls.text}</span></td>
                      <td className="tabular">{formatIsoTimeWib(row.check_out_at)}</td>
                      <td><span className={`badge badge-${outCls.tone}`}>{outCls.text}</span></td>
                      <td className="tabular">{formatMinutes(row.duration_minutes)}</td>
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
