import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { Toasts } from './components/ui';
import Home from './pages/Home';
import Search from './pages/Search';
import Book from './pages/Book';
import Category from './pages/Category';
import Library from './pages/Library';
import LibraryBook from './pages/LibraryBook';
import Activity from './pages/Activity';
import Settings from './pages/Settings';
import { Login, InviteAccept, SetupStart, SetupWizard } from './pages/Setup';
import { useAuth } from './store/auth';
import { restoreLast } from './store/player';

export default function App() {
  const status = useAuth((s) => s.status);
  const load = useAuth((s) => s.load);
  const user = status?.user;

  useEffect(() => {
    load();
    const out = () => load();
    window.addEventListener('bookreaderr:logout', out);
    return () => window.removeEventListener('bookreaderr:logout', out);
  }, [load]);

  const uid = user?.id;
  useEffect(() => {
    if (uid) restoreLast();
  }, [uid]);

  if (!status) return null;

  // 1. Brand new server: create the admin with the link from the log.
  if (status.setupNeeded)
    return (
      <BrowserRouter>
        <Routes>
          <Route path="*" element={<SetupStart />} />
        </Routes>
      </BrowserRouter>
    );

  // 2. Not signed in: sign in, or accept an invite.
  if (!user)
    return (
      <BrowserRouter>
        <Routes>
          <Route path="/invite/:code" element={<InviteAccept />} />
          <Route path="*" element={<Login />} />
        </Routes>
      </BrowserRouter>
    );

  // 3. Admin who has not finished the setup steps yet.
  if (user.role === 'admin' && !status.setupDone)
    return (
      <BrowserRouter>
        <Toasts />
        <Routes>
          <Route path="*" element={<SetupWizard />} />
        </Routes>
      </BrowserRouter>
    );

  return (
    <BrowserRouter>
      <Toasts />
      <Routes>
        <Route path="/setup" element={<Navigate to="/" replace />} />
        <Route path="/invite/:code" element={<Navigate to="/" replace />} />
        <Route element={<Layout />}>
          <Route path="/" element={<Home />} />
          <Route path="/search" element={<Search />} />
          <Route path="/book/:asin" element={<Book />} />
          <Route path="/category/:id" element={<Category />} />
          <Route path="/library" element={<Library />} />
          <Route path="/library/:id" element={<LibraryBook />} />
          <Route path="/activity" element={<Activity />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<div className="p-10 text-center text-ink-400">Page not found.</div>} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
