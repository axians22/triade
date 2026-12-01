import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AuthGate } from './auth/AuthGate.tsx';
import { AuthProvider } from './auth/AuthContext.tsx';
import { Layout } from './components/Layout.tsx';
import { ChannelsPage } from './pages/channels/ChannelsPage.tsx';
import { DiscoveryPage } from './pages/discovery/DiscoveryPage.tsx';
import { NicheDetailPage } from './pages/niches/NicheDetailPage.tsx';
import { NichesPage } from './pages/niches/NichesPage.tsx';
import { NewVideoPage } from './pages/videos/NewVideoPage.tsx';
import { VideoDetailPage } from './pages/videos/VideoDetailPage.tsx';
import { VideosPage } from './pages/videos/VideosPage.tsx';
import { NotFoundPage } from './pages/NotFoundPage.tsx';
import { SettingsPage } from './pages/settings/SettingsPage.tsx';
import { UsersPage } from './pages/UsersPage.tsx';

export function AppRoutes() {
  return (
    <AuthGate>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Navigate to="/videos" replace />} />
          <Route path="discovery" element={<DiscoveryPage />} />
          <Route path="videos" element={<VideosPage />} />
          <Route path="videos/new" element={<NewVideoPage />} />
          <Route path="videos/:id" element={<VideoDetailPage />} />
          <Route path="channels" element={<ChannelsPage />} />
          <Route path="niches" element={<NichesPage />} />
          <Route path="niches/:id" element={<NicheDetailPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="*" element={<NotFoundPage />} />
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
