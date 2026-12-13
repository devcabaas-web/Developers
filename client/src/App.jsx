import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Navigate, Outlet, Route, Routes, useNavigate } from 'react-router-dom';
import { api, setActiveSchool, setCsrf } from './api.js';
import { applyTheme } from './theme.js';
import { dirFor, translate } from './i18n.js';
import Shell from './components/Shell.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import AnalyticsPage from './pages/AnalyticsPage.jsx';
import ResourcePage from './pages/ResourcePage.jsx';
import AttendancePage from './pages/AttendancePage.jsx';
import MarksPage from './pages/MarksPage.jsx';
import ResultsPage from './pages/ResultsPage.jsx';
import UsersPage from './pages/UsersPage.jsx';
import RolesPage from './pages/RolesPage.jsx';
import SchoolsPage from './pages/SchoolsPage.jsx';
import ThemeStudio from './pages/ThemeStudio.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import NotificationsPage from './pages/NotificationsPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';

const SessionContext = createContext(null);

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside the application shell');
  return value;
}

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState([]);
  const [lang, setLangState] = useState(localStorage.getItem('erp.lang') || 'en');
  const navigate = useNavigate();

  const notify = useCallback((message, tone = 'success') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((list) => [...list, { id, message, tone }]);
    setTimeout(() => setToasts((list) => list.filter((item) => item.id !== id)), 4200);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const [me, boot] = await Promise.all([api.get('/auth/me'), api.get('/bootstrap')]);
      setCsrf(me.csrf);
      const nextLang = boot.user?.locale || me.user?.locale || localStorage.getItem('erp.lang') || 'en';
      setLangState(nextLang);
      localStorage.setItem('erp.lang', nextLang);
      const merged = {
        ...boot,
        user: boot.user || me.user,
        csrf: me.csrf,
        student: me.student ?? boot.student ?? null,
        unread_notifications: boot.unread_notifications ?? me.unread_notifications ?? 0,
        theme: boot.theme || me.theme,
      };
      applyTheme(merged.theme);
      setSession(merged);
      return merged;
    } catch (error) {
      if (error.status === 401) setSession(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const onUnauthorized = () => setSession(null);
    window.addEventListener('erp:unauthorized', onUnauthorized);
    return () => window.removeEventListener('erp:unauthorized', onUnauthorized);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dirFor(lang);
  }, [lang]);

  const setLang = useCallback(
    async (next) => {
      setLangState(next);
      localStorage.setItem('erp.lang', next);
      if (session?.user) {
        try {
          await api.put('/auth/locale', { locale: next });
        } catch {
          /* language stays local when the server rejects the value */
        }
      }
    },
    [session],
  );

  const t = useCallback((key, vars) => translate(lang, key, vars), [lang]);

  const can = useCallback(
    (module, action = 'view') => {
      const permissions = session?.permissions || [];
      if (permissions.includes('*')) return true;
      return permissions.includes(`${module}:${action}`) || permissions.includes(`${module}:manage`);
    },
    [session],
  );

  const saveTheme = useCallback(async (theme) => {
    const result = await api.put('/settings/theme', { theme });
    applyTheme(result.theme);
    setSession((current) => (current ? { ...current, theme: result.theme } : current));
    return result.theme;
  }, []);

  const resetTheme = useCallback(async (preset) => {
    const result = await api.post('/settings/theme/reset', preset ? { preset } : {});
    applyTheme(result.theme);
    setSession((current) => (current ? { ...current, theme: result.theme } : current));
    return result.theme;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      /* the local session is cleared regardless */
    }
    setCsrf(null);
    setSession(null);
    navigate('/login', { replace: true });
  }, [navigate]);

  const switchSchool = useCallback(
    async (schoolId) => {
      setActiveSchool(schoolId);
      const next = await refresh();
      try {
        const theme = await api.get('/settings/theme');
        applyTheme(theme.theme);
        if (next) setSession((current) => (current ? { ...current, theme: theme.theme } : current));
      } catch {
        /* platform theme remains applied */
      }
      return next;
    },
    [refresh],
  );

  const value = useMemo(
    () => ({ session, loading, lang, setLang, t, can, notify, refresh, saveTheme, resetTheme, signOut, switchSchool }),
    [session, loading, lang, setLang, t, can, notify, refresh, saveTheme, resetTheme, signOut, switchSchool],
  );

  return (
    <SessionContext.Provider value={value}>
      <Routes>
        <Route
          path="/login"
          element={
            loading ? (
              <div className="loading-screen">
                <div className="spinner" />
                <span>{translate(lang, 'app.loading')}</span>
              </div>
            ) : session ? (
              <Navigate to="/" replace />
            ) : (
              <Login />
            )
          }
        />
        <Route
          element={
            loading ? (
              <div className="loading-screen">
                <div className="spinner" />
                <span>{translate(lang, 'app.loading')}</span>
              </div>
            ) : session ? (
              <Shell />
            ) : (
              <Navigate to="/login" replace />
            )
          }
        >
          <Route index element={<Dashboard />} />
          <Route path="analytics" element={<AnalyticsPage />} />
          <Route path="attendance" element={<AttendancePage />} />
          <Route path="marks" element={<MarksPage />} />
          <Route path="results" element={<ResultsPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="roles" element={<RolesPage />} />
          <Route path="schools" element={<SchoolsPage />} />
          <Route path="theme" element={<ThemeStudio />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="r/:resource" element={<ResourcePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>

      <div className="toast-stack" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast ${toast.tone === 'error' ? 'error' : ''}`}>
            {toast.message}
          </div>
        ))}
      </div>
    </SessionContext.Provider>
  );
}

export { SessionContext };
