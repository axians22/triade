import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router';
import { AuthGate } from './auth/AuthGate.tsx';
import { AuthProvider } from './auth/AuthContext.tsx';
import { Layout } from './components/Layout.tsx';
import { ChannelScreen } from './pages/channels/ChannelScreen.tsx';
import { ChannelSettingsTab } from './pages/channels/ChannelSettingsTab.tsx';
import { ChannelVideosTab } from './pages/channels/ChannelVideosTab.tsx';
import { DiscoveryPage } from './pages/discovery/DiscoveryPage.tsx';
import { ChannelsPage } from './pages/channels/ChannelsPage.tsx';
import { NewChannelPage } from './pages/channels/NewChannelPage.tsx';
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
            <Route index element={<Moved to={() => '/channels'} />} />
            <Route path="channels" element={<ChannelsPage />} />
            <Route path="channels/new" element={<NewChannelPage />} />
            {/* Old addresses: a channel was a niche, listed under themes. */}
            <Route path="themes" element={<Moved to={() => '/channels'} />} />
            <Route path="themes/new" element={<Moved to={() => '/channels/new'} />} />
            <Route path="themes/:id" element={<Moved to={(id) => `/channels/${id}`} />} />
            <Route path="niches" element={<Moved to={() => '/channels'} />} />
            <Route path="niches/:id" element={<Moved to={(id) => `/channels/${id}`} />} />
            <Route path="channels/:id" element={<ChannelScreen />}>
              <Route index element={<ChannelVideosTab />} />
              <Route path="settings" element={<ChannelSettingsTab />} />
            </Route>
            <Route path="discovery" element={<DiscoveryPage />} />
            <Route path="videos" element={<VideosPage />} />
            <Route path="videos/new" element={<NewVideoPage />} />
            <Route path="videos/:id" element={<VideoDetailPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="users" element={<Navigate to="/settings?tab=users" replace />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </AuthGate>
    </AuthProvider>
  );
}

export function AppRoutes() {
  return <PanelRoutes />;
}

export function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
