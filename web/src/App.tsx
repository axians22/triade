import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AuthGate } from './auth/AuthGate.tsx';
import { AuthProvider } from './auth/AuthContext.tsx';
import { Layout } from './components/Layout.tsx';
import { PlaceholderPage } from './pages/PlaceholderPage.tsx';

export function AppRoutes() {
  return (
    <AuthGate>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Navigate to="/videos" replace />} />
          <Route path="*" element={<PlaceholderPage />} />
        </Route>
      </Routes>
    </AuthGate>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}
