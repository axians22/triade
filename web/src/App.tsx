import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router';
import { AuthGate } from './auth/AuthGate.tsx';
import { AuthProvider } from './auth/AuthContext.tsx';
import { Layout } from './components/Layout.tsx';
import { BlogRoutes } from './pages/blog/BlogPages.tsx';
import { ChannelPageTab } from './pages/channels/ChannelSitePage.tsx';
import { ChannelScreen } from './pages/channels/ChannelScreen.tsx';
import { ChannelSettingsTab } from './pages/channels/ChannelSettingsTab.tsx';
import { ChannelVideosTab } from './pages/channels/ChannelVideosTab.tsx';
import { DiscoveryPage } from './pages/discovery/DiscoveryPage.tsx';
import { GuidePage } from './pages/guide/GuidePage.tsx';
import { NewChannelPage } from './pages/themes/NewChannelPage.tsx';
import { ThemesPage } from './pages/themes/ThemesPage.tsx';
import { NewVideoPage } from './pages/videos/NewVideoPage.tsx';
import { VideoDetailPage } from './pages/videos/VideoDetailPage.tsx';
import { VideosPage } from './pages/videos/VideosPage.tsx';
import { NotFoundPage } from './pages/NotFoundPage.tsx';
import { SettingsPage } from './pages/settings/SettingsPage.tsx';

/** Sends an old address to its new one, keeping the query (Google's ?result=, bookmarks). */
function Moved({ to }: { to: (id: string) => string }) {
  const { id = '' } = useParams();
  const { search, hash } = useLocation();
  return <Navigate replace to={`${to(id)}${search}${hash}`} />;
}

function PanelRoutes() {
  return (
    <AuthProvider>
      <AuthGate>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Moved to={() => '/themes'} />} />
            <Route path="themes" element={<ThemesPage />} />
            <Route path="themes/new" element={<NewChannelPage />} />
            {/* What was a niche is a channel now. */}
            <Route path="themes/:id" element={<Moved to={(id) => `/channels/${id}`} />} />
            <Route path="niches" element={<Moved to={() => '/themes'} />} />
            <Route path="niches/:id" element={<Moved to={(id) => `/channels/${id}`} />} />
            <Route path="channels" element={<Moved to={() => '/themes'} />} />
            <Route path="channels/:id" element={<ChannelScreen />}>
              <Route index element={<ChannelVideosTab />} />
              <Route path="page" element={<ChannelPageTab />} />
              <Route path="settings" element={<ChannelSettingsTab />} />
            </Route>
            <Route path="discovery" element={<DiscoveryPage />} />
            <Route path="videos" element={<VideosPage />} />
            <Route path="videos/new" element={<NewVideoPage />} />
            <Route path="videos/:id" element={<VideoDetailPage />} />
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
