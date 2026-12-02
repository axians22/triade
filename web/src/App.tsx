import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AuthGate } from './auth/AuthGate.tsx';
import { AuthProvider } from './auth/AuthContext.tsx';
import { Layout } from './components/Layout.tsx';
import { BlogRoutes } from './pages/blog/BlogPages.tsx';
import { ChannelPage } from './pages/channels/ChannelPage.tsx';
import { ChannelsPage } from './pages/channels/ChannelsPage.tsx';
import { DiscoveryPage } from './pages/discovery/DiscoveryPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { GuidePage } from './pages/guide/GuidePage.tsx';
import { NicheDetailPage } from './pages/niches/NicheDetailPage.tsx';
import { NichesPage } from './pages/niches/NichesPage.tsx';
import { NewVideoPage } from './pages/videos/NewVideoPage.tsx';
import { VideoDetailPage } from './pages/videos/VideoDetailPage.tsx';
import { VideosPage } from './pages/videos/VideosPage.tsx';
import { NotFoundPage } from './pages/NotFoundPage.tsx';
import { SettingsPage } from './pages/settings/SettingsPage.tsx';

function PanelRoutes() {
  return (
    <AuthProvider>
      <AuthGate>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<HomePage />} />
            <Route path="discovery" element={<DiscoveryPage />} />
            <Route path="videos" element={<VideosPage />} />
            <Route path="videos/new" element={<NewVideoPage />} />
            <Route path="videos/:id" element={<VideoDetailPage />} />
            <Route path="channels" element={<ChannelsPage />} />
            <Route path="channels/:id" element={<ChannelPage />} />
            <Route path="niches" element={<NichesPage />} />
            <Route path="niches/:id" element={<NicheDetailPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="users" element={<Navigate to="/settings?tab=users" replace />} />
            <Route path="guide" element={<GuidePage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </AuthGate>
    </AuthProvider>
  );
}

/** The public channel pages (/blog, no sign-in, ADR 0019) and, behind the sign-in, the panel. */
export function AppRoutes() {
  return (
    <Routes>
      <Route path="blog/*" element={<BlogRoutes />} />
      <Route path="*" element={<PanelRoutes />} />
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
