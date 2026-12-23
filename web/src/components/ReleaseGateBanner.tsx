import { AlertTriangle } from 'lucide-react';

export function ReleaseGateBanner({ compact = false }: { compact?: boolean }) {
  return (
    <div className="release-banner" role="alert" data-testid="release-gate-banner">
      <AlertTriangle size={compact ? 16 : 18} style={{ flexShrink: 0 }} />
      <div>
        <strong>Status Rilis Biometrik: Belum Disetujui (FACE_VERIFICATION_RELEASE_APPROVED=false).</strong>{' '}
        Risiko False Acceptance masih terbuka dan sedang menunggu kalibrasi empiris. Mode operasional dikunci; gunakan mode demo/uji coba (dry-run).
      </div>
    </div>
  );
}
