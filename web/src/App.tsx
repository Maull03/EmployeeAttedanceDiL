import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout } from '@/components/AdminLayout';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { AttendanceHistoryPage } from '@/pages/AttendanceHistoryPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { EmployeesPage } from '@/pages/EmployeesPage';
import { EvaluationPage } from '@/pages/EvaluationPage';
import { FaceRegistrationPage } from '@/pages/FaceRegistrationPage';
import { KioskPage } from '@/pages/KioskPage';
import { LoginPage } from '@/pages/LoginPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { WorkstationSettingsPage } from '@/pages/WorkstationSettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<KioskPage />} />
          <Route path="/kiosk" element={<KioskPage />} />
          <Route path="/admin/login" element={<LoginPage />} />
          <Route element={<ProtectedRoute />}>
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<DashboardPage />} />
              <Route path="employees" element={<EmployeesPage />} />
              <Route path="employees/:id/face" element={<FaceRegistrationPage />} />
              <Route path="face-registration" element={<FaceRegistrationPage />} />
              <Route path="attendance" element={<AttendanceHistoryPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="evaluation" element={<EvaluationPage />} />
              <Route path="workstation" element={<WorkstationSettingsPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
