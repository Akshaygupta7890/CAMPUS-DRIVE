import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Spinner } from './components/ui';
import { Protected } from './context/auth';
import { AuthPage, Landing, NotFound, SharePage } from './pages/Public';

const AppLayout = lazy(() => import('./layouts/AppLayout'));
const Files = lazy(() => import('./pages/Files'));
const FileDetail = lazy(() => import('./pages/Files').then((m) => ({ default: m.FileDetail })));
const page = (name: 'Overview' | 'StoragePage' | 'ActivityPage' | 'SharedPage' | 'MembersPage' | 'SettingsPage' | 'ProfilePage') => {
  const C = lazy(() => import('./pages/Workspace').then((m) => ({ default: m[name] })));
  return <C />;
};
const routes = { overview: page('Overview'), shared: page('SharedPage'), activity: page('ActivityPage'), storage: page('StoragePage'), members: page('MembersPage'), settings: page('SettingsPage'), profile: page('ProfilePage') };

export default function App() {
  return <Suspense fallback={<Spinner />}><Routes>
    <Route path="/" element={<Landing />} />
    <Route path="/login" element={<AuthPage key="login" mode="login" />} />
    <Route path="/signup" element={<AuthPage key="signup" mode="signup" />} />
    <Route path="/forgot-password" element={<AuthPage key="forgot" mode="forgot" />} />
    <Route path="/reset-password" element={<AuthPage key="reset" mode="reset" />} />
    <Route path="/share/:token" element={<SharePage />} />
    <Route path="/app" element={<Protected><AppLayout /></Protected>}>
      <Route index element={routes.overview} />
      <Route path="files" element={<Files />} />
      <Route path="files/:id" element={<FileDetail />} />
      {(['shared', 'activity', 'storage', 'members', 'settings', 'profile'] as const).map((p) => <Route key={p} path={p} element={routes[p]} />)}
    </Route>
    <Route path="*" element={<NotFound />} />
  </Routes></Suspense>;
}
