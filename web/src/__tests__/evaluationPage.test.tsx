import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EvaluationPage } from '@/pages/EvaluationPage';

describe('EvaluationPage backend summary contract alignment', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('reads experiment_matrix.complete and overall.overall_accuracy_percent from backend response', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/evaluation/summary')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              target_per_scenario: 56,
              scenarios: {
                REAL: {
                  total: 56,
                  accepted: 53,
                  rejected: 3,
                  far_percent: 0,
                  frr_percent: 5.4,
                  attack_rejection_rate_percent: 0,
                  liveness_rejected: 2,
                  identity_rejected: 1,
                  misidentified: 0,
                  other_rejected: 0,
                  technical_excluded: 1,
                  accuracy_percent: 94.6,
                },
                PRINT: {
                  total: 56,
                  accepted: 0,
                  rejected: 56,
                  far_percent: 0,
                  frr_percent: 0,
                  attack_rejection_rate_percent: 100,
                  liveness_rejected: 56,
                  identity_rejected: 0,
                  misidentified: 0,
                  other_rejected: 0,
                  technical_excluded: 0,
                  accuracy_percent: 100,
                },
                SCREEN: {
                  total: 56,
                  accepted: 2,
                  rejected: 54,
                  far_percent: 3.6,
                  frr_percent: 0,
                  attack_rejection_rate_percent: 96.4,
                  liveness_rejected: 54,
                  identity_rejected: 0,
                  misidentified: 0,
                  other_rejected: 0,
                  technical_excluded: 0,
                  accuracy_percent: 96.4,
                },
              },
              breakdown: {
                overall: {
                  total_trials_recorded: 169,
                  total_valid_trials: 168,
                  total_target_trials: 168,
                  technical_excluded: 1,
                  overall_accuracy_percent: 97.0,
                },
                experiment_matrix: {
                  complete: true,
                  target_total: 168,
                  actual_valid_total: 168,
                  incomplete_scenarios: [],
                },
                eer: {
                  available: false,
                  eer_percent: null,
                  threshold: null,
                  reason: 'Data sampel uji belum mencukupi untuk kurva EER.',
                },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url.includes('/evaluation/trials')) {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`));
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <EvaluationPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Lengkap')).toBeInTheDocument();
      expect(screen.getByText('97%')).toBeInTheDocument();
      expect(screen.getByText('168')).toBeInTheDocument();
      expect(screen.getByText('Eksklusi teknis: 1')).toBeInTheDocument();
    });
  });
});
