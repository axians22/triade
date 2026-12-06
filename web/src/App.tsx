import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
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

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate replace to="/channels" />} />
        <Route path="channels" element={<ChannelsPage />} />
        <Route path="channels/new" element={<NewChannelPage />} />
        <Route path="channels/:id" element={<ChannelScreen />}>
          <Route index element={<ChannelVideosTab />} />
          <Route path="settings" element={<ChannelSettingsTab />} />
        </Route>
        <Route path="discovery" element={<DiscoveryPage />} />
        <Route path="videos" element={<VideosPage />} />
        <Route path="videos/new" element={<NewVideoPage />} />
        <Route path="videos/:id" element={<VideoDetailPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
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
