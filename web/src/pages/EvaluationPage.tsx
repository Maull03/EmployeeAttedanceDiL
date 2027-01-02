import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { apiRequest, downloadAuthenticatedCsv } from '@/api/client';
import type { EvaluationSummary, EvaluationTrial } from '@/api/types';
import { formatIsoDateTimeWib } from '@/lib/format';

export function EvaluationPage() {
  const queryClient = useQueryClient();
  const [scenario, setScenario] = useState('');
  const [exporting, setExporting] = useState(false);

  const { data: summary } = useQuery({
    queryKey: ['evaluation-summary'],
    queryFn: () => apiRequest<EvaluationSummary>('/evaluation/summary'),
  });

  const qs = scenario ? `?scenario=${encodeURIComponent(scenario)}` : '';
  const { data: trials = [], isLoading } = useQuery({
    queryKey: ['evaluation-trials', scenario],
    queryFn: () => apiRequest<EvaluationTrial[]>(`/evaluation/trials${qs}`),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiRequest(`/evaluation/trials/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['evaluation-trials'] });
      void queryClient.invalidateQueries({ queryKey: ['evaluation-summary'] });
    },
  });

  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadAuthenticatedCsv('/evaluation/export.csv', 'evaluation_trials.csv');
    } finally {
      setExporting(false);
    }
  };

  const overall = summary?.breakdown?.overall;
  const experimentMatrix = summary?.breakdown?.experiment_matrix;
  const matrixComplete =
    experimentMatrix?.complete ?? overall?.matrix_complete ?? false;
  const overallAccuracy =
    overall?.overall_accuracy_percent ?? overall?.accuracy_percent ?? 0;
  const eer = summary?.breakdown?.eer;

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Evaluasi Biometrik (168 Percobaan)</h1>
          <p className="page-subtitle">
            Ringkasan FAR, FRR, Attack Rejection Rate, Accuracy, dan status EER. Data reproduksi FA-2 dikelola terpisah pada branch diagnostik.
          </p>
        </div>
        <button type="button" className="btn btn-primary" disabled={exporting} onClick={() => void handleExport()}>
          <Download size={16} />
          Ekspor Evaluasi CSV
        </button>
      </div>

      <section className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Total Percobaan Valid</span>
          <span className="kpi-value tabular">{overall?.total_valid_trials ?? 0}</span>
          <span className="kpi-hint">Target matriks: {overall?.total_target_trials ?? 168}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Matriks 168</span>
          <span className="kpi-value" style={{ fontSize: 20 }}>
            {matrixComplete ? 'Lengkap' : 'Belum Lengkap'}
          </span>
          <span className="kpi-hint">
            Eksklusi teknis: {overall?.technical_excluded ?? 0}
          </span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Akurasi Keseluruhan</span>
          <span className="kpi-value tabular">{overallAccuracy}%</span>
          <span className="kpi-hint">Dari data tersimpan aktual</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Status EER</span>
          <span className="kpi-value tabular" style={{ fontSize: 20 }}>
            {eer?.available && eer.eer_percent !== null ? `${eer.eer_percent}%` : 'Belum Tersedia'}
          </span>
          <span className="kpi-hint">{eer?.reason ?? 'Menunggu sampel genuine & impostor'}</span>
        </div>
      </section>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Ringkasan per Skenario</h2>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Skenario</th>
                <th>Valid / Target</th>
                <th>Diterima</th>
                <th>Ditolak</th>
                <th>FAR</th>
                <th>FRR</th>
                <th>ARR</th>
                <th>Akurasi</th>
              </tr>
            </thead>
            <tbody>
              {(['REAL', 'PRINT', 'SCREEN'] as const).map((key) => {
                const s = summary?.scenarios[key];
                return (
                  <tr key={key}>
                    <td style={{ fontWeight: 700 }}>{key}</td>
                    <td className="tabular">{s?.total ?? 0} / {summary?.target_per_scenario ?? 56}</td>
                    <td className="tabular">{s?.accepted ?? 0}</td>
                    <td className="tabular">{s?.rejected ?? 0}</td>
                    <td className="tabular">{s?.far_percent ?? 0}%</td>
                    <td className="tabular">{s?.frr_percent ?? 0}%</td>
                    <td className="tabular">{s?.attack_rejection_rate_percent ?? 0}%</td>
                    <td className="tabular">{s?.accuracy_percent ?? 0}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Daftar Percobaan Resmi</h2>
          <select className="select" aria-label="Filter skenario" value={scenario} onChange={(e) => setScenario(e.target.value)}>
            <option value="">Semua Skenario</option>
            <option value="REAL">REAL</option>
            <option value="PRINT">PRINT</option>
            <option value="SCREEN">SCREEN</option>
          </select>
        </div>
        <div className="table-wrap">
          {isLoading ? (
            <div className="empty-state">Memuat percobaan…</div>
          ) : trials.length === 0 ? (
            <div className="empty-state">Belum ada data percobaan resmi tersimpan.</div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Waktu (WIB)</th>
                  <th>Skenario</th>
                  <th>Varian / Cahaya / Jarak</th>
                  <th>Status</th>
                  <th>Alasan</th>
                  <th>Jarak Match</th>
                  <th style={{ textAlign: 'right' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {trials.map((t) => (
                  <tr key={t.id}>
                    <td className="tabular">#{t.id}</td>
                    <td className="tabular" style={{ fontSize: 12 }}>{formatIsoDateTimeWib(t.created_at)}</td>
                    <td style={{ fontWeight: 600 }}>{t.scenario ?? '—'}</td>
                    <td style={{ fontSize: 13 }}>{t.variant ?? '—'} · {t.lighting ?? '—'} · {t.distance_cm ? `${t.distance_cm}cm` : '—'}</td>
                    <td>
                      <span className={`badge ${t.status === 'accepted' ? 'badge-success' : 'badge-danger'}`}>
                        {t.status === 'accepted' ? 'Diterima' : 'Ditolak'}
                      </span>
                    </td>
                    <td>{t.reason ?? '—'}</td>
                    <td className="tabular">{t.match_distance ?? '—'}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => deleteMutation.mutate(t.id)}
                        disabled={deleteMutation.isPending}
                      >
                        <Trash2 size={13} />
                        Hapus
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}
