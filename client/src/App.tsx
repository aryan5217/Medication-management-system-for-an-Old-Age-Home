import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ThemeProvider } from './context/ThemeContext';
import { AlertBadgeProvider } from './context/AlertBadgeContext';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { LandingPage } from './pages/LandingPage';
import { AboutPage, ContactPage, FeaturesPage, HowItWorksPage } from './pages/InfoPages';
import { LoginPage } from './pages/LoginPage';
import { ResidentLoginPage } from './pages/ResidentLoginPage';
import { DashboardLayout } from './components/DashboardLayout';
import { Logo } from './components/Logo';
import { DashboardPage } from './pages/DashboardPage';
import { ResidentsPage } from './pages/ResidentsPage';
import { PrescriptionsPage } from './pages/PrescriptionsPage';
import { SchedulePage } from './pages/SchedulePage';
import { AdministrationPage } from './pages/AdministrationPage';
import { HistoryPage } from './pages/HistoryPage';
import { InventoryPage } from './pages/InventoryPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ReportsPage } from './pages/ReportsPage';
import { StaffPage } from './pages/StaffPage';
import { SettingsPage } from './pages/SettingsPage';
import { FamilyDashboardPage } from './pages/FamilyDashboardPage';
import { FamilyLinksAdminPage } from './pages/FamilyLinksAdminPage';
import { DoctorReportsPage } from './pages/DoctorReportsPage';
import { MealSchedulesPage } from './pages/MealSchedulesPage';
import { EscalationsPage } from './pages/EscalationsPage';
import { ResidentPortalPage } from './pages/ResidentPortalPage';
import { StaffRole } from './types';

const staffClinicalRoles: StaffRole[] = ['Administrator', 'Manager', 'Nurse', 'Caregiver', 'Doctor'];

const ProtectedRoute: React.FC<{ children: React.ReactNode; roles?: StaffRole[] }> = ({
  children,
  roles,
}) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-paper flex flex-col items-center justify-center gap-3 text-sm text-muted">
        <Logo surface="auto" size="lg" />
        <span>Loading care workspace...</span>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) {
    const fallback =
      user.role === 'Resident'
        ? '/app/resident'
        : user.role === 'Family'
        ? '/app/family'
        : user.role === 'Doctor'
        ? '/app/doctor-reports'
        : '/app/dashboard';
    return <Navigate to={fallback} replace />;
  }
  return <>{children}</>;
};

const AppIndexRedirect: React.FC = () => {
  const { user } = useAuth();
  if (user?.role === 'Resident') return <Navigate to="/app/resident" replace />;
  if (user?.role === 'Family') return <Navigate to="/app/family" replace />;
  if (user?.role === 'Doctor') return <Navigate to="/app/doctor-reports" replace />;
  return <Navigate to="/app/dashboard" replace />;
};

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <AlertBadgeProvider>
              <Routes>
                {/* Public Dose Daylight Editorial Routes */}
                <Route path="/" element={<LandingPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/features" element={<FeaturesPage />} />
                <Route path="/how-it-works" element={<HowItWorksPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/resident-login" element={<ResidentLoginPage />} />

                {/* Authenticated Healthcare Operations App (Daylight + Night-Shift Dark Mode) */}
                <Route
                  path="/app"
                  element={
                    <ProtectedRoute>
                      <DashboardLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<AppIndexRedirect />} />
                  <Route path="dashboard" element={<ProtectedRoute roles={staffClinicalRoles}><DashboardPage /></ProtectedRoute>} />
                  <Route path="residents" element={<ProtectedRoute roles={staffClinicalRoles}><ResidentsPage /></ProtectedRoute>} />
                  <Route path="prescriptions" element={<ProtectedRoute roles={staffClinicalRoles}><PrescriptionsPage /></ProtectedRoute>} />
                  <Route path="schedule" element={<ProtectedRoute roles={staffClinicalRoles}><SchedulePage /></ProtectedRoute>} />
                  <Route path="administration" element={<ProtectedRoute roles={['Administrator', 'Manager', 'Nurse', 'Caregiver']}><AdministrationPage /></ProtectedRoute>} />
                  <Route path="history" element={<ProtectedRoute roles={staffClinicalRoles}><HistoryPage /></ProtectedRoute>} />
                  <Route path="inventory" element={<ProtectedRoute roles={staffClinicalRoles}><InventoryPage /></ProtectedRoute>} />
                  <Route path="notifications" element={<ProtectedRoute roles={staffClinicalRoles}><NotificationsPage /></ProtectedRoute>} />
                  <Route path="reports" element={<ProtectedRoute roles={['Administrator', 'Manager', 'Nurse', 'Doctor']}><ReportsPage /></ProtectedRoute>} />
                  <Route path="doctor-reports" element={<ProtectedRoute roles={['Doctor', 'Administrator', 'Manager', 'Nurse']}><DoctorReportsPage /></ProtectedRoute>} />
                  <Route path="meal-schedules" element={<ProtectedRoute roles={staffClinicalRoles}><MealSchedulesPage /></ProtectedRoute>} />
                  <Route path="escalations" element={<ProtectedRoute roles={staffClinicalRoles}><EscalationsPage /></ProtectedRoute>} />
                  <Route path="resident" element={<ProtectedRoute roles={['Resident']}><ResidentPortalPage /></ProtectedRoute>} />
                  <Route path="family" element={<ProtectedRoute roles={['Family']}><FamilyDashboardPage /></ProtectedRoute>} />
                  <Route path="family-admin" element={<ProtectedRoute roles={['Administrator', 'Manager']}><FamilyLinksAdminPage /></ProtectedRoute>} />
                  <Route
                    path="staff"
                    element={
                      <ProtectedRoute roles={['Administrator', 'Manager']}>
                        <StaffPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="settings" element={<SettingsPage />} />
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </AlertBadgeProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
};

export default App;
