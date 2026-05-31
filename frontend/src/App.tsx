import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/auth';
import LoginPage from './pages/LoginPage';
import MeetingsPage from './pages/MeetingsPage';
import MeetingDetailPage from './pages/MeetingDetailPage';
import TranscriptPage from './pages/TranscriptPage';
import MinutesPage from './pages/MinutesPage';

function Protected({ children }: { children: React.ReactNode }) {
  const { isReady, user } = useAuth();
  if (!isReady) return <div style={{ padding: 16 }}>Đang tải...</div>;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/"
          element={
            <Protected>
              <MeetingsPage />
            </Protected>
          }
        />
        <Route
          path="/meetings/:id"
          element={
            <Protected>
              <MeetingDetailPage />
            </Protected>
          }
        />
        <Route
          path="/recordings/:recordingId/transcript"
          element={
            <Protected>
              <TranscriptPage />
            </Protected>
          }
        />
        <Route
          path="/meetings/:id/minutes"
          element={
            <Protected>
              <MinutesPage />
            </Protected>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}

