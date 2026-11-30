import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { AppProvider, useApp } from './hooks/useApp';
import { FeedbackProvider, Spinner } from './components/ui';
import { QuickInteractionProvider } from './components/QuickInteraction';
import { AppLayout } from './layouts/AppLayout';
import { isConfigured } from './lib/supabase';
import LoginPage, { NoAccessPage, NotConfiguredPage } from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import AttendancePage from './pages/AttendancePage';
import ParticipantsPage from './pages/ParticipantsPage';
import ParticipantDetailPage from './pages/ParticipantDetailPage';
import GroupsPage from './pages/GroupsPage';
import LogsPage from './pages/LogsPage';
import FollowupPage from './pages/FollowupPage';
import ScriptsPage from './pages/ScriptsPage';
import ProtocolsPage from './pages/ProtocolsPage';
import IncidentsPage from './pages/IncidentsPage';
import QuestionnairesPage from './pages/QuestionnairesPage';
import SummariesPage from './pages/SummariesPage';
import ExportsPage from './pages/ExportsPage';
import SettingsPage from './pages/SettingsPage';
import PortalPage from './pages/portal/PortalPage';

function StaffGate({ children }: { children: ReactNode }) {
  const { session, profile, loading } = useAuth();
  if (!isConfigured) return <NotConfiguredPage />;
  if (loading) return <Spinner />;
  if (!session) return <LoginPage />;
  if (!profile?.role || !profile.active) return <NoAccessPage />;
  return <>{children}</>;
}

function AppReady({ children }: { children: ReactNode }) {
  const { ready } = useApp();
  return ready ? <>{children}</> : <Spinner label="Cargando jornada…" />;
}

export default function App() {
  return (
    <HashRouter>
      <FeedbackProvider>
        <Routes>
          {/* Acceso de participantes: sin cuenta, con código temporal */}
          <Route path="/p" element={<PortalPage />} />
          <Route path="/p/:code" element={<PortalPage />} />
          <Route
            path="/*"
            element={
              <AuthProvider>
                <StaffGate>
                  <AppProvider>
                    <AppReady>
                      <QuickInteractionProvider>
                        <Routes>
                          <Route element={<AppLayout />}>
                            <Route index element={<DashboardPage />} />
                            <Route path="asistencia" element={<AttendancePage />} />
                            <Route path="participantes" element={<ParticipantsPage />} />
                            <Route path="participantes/:id" element={<ParticipantDetailPage />} />
                            <Route path="grupos" element={<GroupsPage />} />
                            <Route path="bitacoras" element={<LogsPage />} />
                            <Route path="seguimiento" element={<FollowupPage />} />
                            <Route path="guiones" element={<ScriptsPage />} />
                            <Route path="protocolos" element={<ProtocolsPage />} />
                            <Route path="incidencias" element={<IncidentsPage />} />
                            <Route path="cuestionarios" element={<QuestionnairesPage />} />
                            <Route path="resumenes" element={<SummariesPage />} />
                            <Route path="exportaciones" element={<ExportsPage />} />
                            <Route path="configuracion" element={<SettingsPage />} />
                            <Route path="*" element={<Navigate to="/" replace />} />
                          </Route>
                        </Routes>
                      </QuickInteractionProvider>
                    </AppReady>
                  </AppProvider>
                </StaffGate>
              </AuthProvider>
            }
          />
        </Routes>
      </FeedbackProvider>
    </HashRouter>
  );
}
