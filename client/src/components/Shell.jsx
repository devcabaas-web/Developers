import { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useSession } from '../App.jsx';
import { LANGUAGES, humanise } from '../i18n.js';
import { api, getActiveSchool } from '../api.js';
import Icon from './Icon.jsx';

const NAV = [
  {
    title: 'nav.overview',
    items: [
      { key: 'dashboard', to: '/', icon: 'dashboard', module: 'dashboard' },
      { key: 'analytics', to: '/analytics', icon: 'analytics', module: 'analytics' },
    ],
  },
  {
    title: 'nav.students',
    items: [
      { res: 'students', icon: 'students' },
      { res: 'guardians', icon: 'users' },
      { res: 'student_documents', icon: 'clipboard' },
    ],
  },
  {
    title: 'nav.staff',
    items: [
      { res: 'staff', icon: 'staff' },
      { res: 'staff_attendance', icon: 'calendar' },
      { res: 'leave_requests', icon: 'clipboard' },
      { res: 'payroll_runs', icon: 'wallet' },
      { res: 'performance_reviews', icon: 'chart' },
    ],
  },
  {
    title: 'nav.academics',
    items: [
      { res: 'academic_years', icon: 'calendar' },
      { res: 'terms', icon: 'calendar' },
      { res: 'classes', icon: 'schools' },
      { res: 'sections', icon: 'clipboard' },
      { res: 'subjects', icon: 'book' },
      { res: 'class_subjects', icon: 'clipboard' },
      { res: 'timetable_slots', icon: 'calendar' },
      { key: 'attendance', to: '/attendance', icon: 'check', module: 'attendance' },
      { key: 'results', to: '/results', icon: 'chart', module: 'exams' },
    ],
  },
  {
    title: 'nav.exams',
    items: [
      { res: 'exams', icon: 'exams' },
      { res: 'exam_subjects', icon: 'clipboard' },
      { key: 'marks', to: '/marks', icon: 'edit', module: 'exams', action: 'edit' },
      { res: 'grade_scales', icon: 'chart' },
    ],
  },
  {
    title: 'nav.finance',
    items: [
      { res: 'fee_structures', icon: 'wallet' },
      { res: 'student_fees', icon: 'wallet' },
      { res: 'payments', icon: 'finance' },
      { res: 'expenses', icon: 'finance' },
      { res: 'other_income', icon: 'finance' },
    ],
  },
  {
    title: 'nav.library',
    items: [
      { res: 'books', icon: 'book' },
      { res: 'book_categories', icon: 'book' },
      { res: 'book_loans', icon: 'library' },
    ],
  },
  {
    title: 'nav.transport',
    items: [
      { res: 'vehicles', icon: 'transport' },
      { res: 'drivers', icon: 'users' },
      { res: 'routes', icon: 'transport' },
      { res: 'route_stops', icon: 'transport' },
      { res: 'student_transport', icon: 'transport' },
    ],
  },
  {
    title: 'nav.inventory',
    items: [
      { res: 'assets', icon: 'inventory' },
      { res: 'purchases', icon: 'inventory' },
      { res: 'stock_movements', icon: 'inventory' },
    ],
  },
  {
    title: 'nav.communication',
    items: [
      { res: 'announcements', icon: 'communication' },
      { res: 'messages', icon: 'message' },
      { key: 'notifications', to: '/notifications', icon: 'bell' },
    ],
  },
  {
    title: 'nav.administration',
    items: [
      { key: 'users', to: '/users', icon: 'users', module: 'users' },
      { key: 'roles', to: '/roles', icon: 'roles', module: 'roles' },
      { key: 'schools', to: '/schools', icon: 'schools', platform: true },
      { key: 'theme', to: '/theme', icon: 'theme', module: 'settings', action: 'manage' },
      { key: 'settings', to: '/settings', icon: 'settings', module: 'settings' },
      { res: 'audit_logs', icon: 'audit' },
    ],
  },
];

export default function Shell() {
  const { session, t, can, signOut, switchSchool, setLang, lang } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [results, setResults] = useState([]);
  const [switching, setSwitching] = useState(false);

  const resources = session.resources || {};
  const isPlatform = Boolean(session.is_platform);

  const groups = useMemo(() => {
    return NAV.map((group) => {
      const items = group.items
        .map((item) => {
          if (item.res) {
            const def = resources[item.res];
            if (!def) return null;
            if (!can(def.module, 'view')) return null;
            const translated = t(`nav.${item.res}`);
            return {
              to: `/r/${item.res}`,
              label: translated !== `nav.${item.res}` ? translated : def.label || humanise(item.res),
              icon: item.icon || 'clipboard',
            };
          }
          if (item.platform && !isPlatform) return null;
          if (item.module && !can(item.module, item.action || 'view')) return null;
          const label = t(`nav.${item.key}`);
          return { to: item.to, label: label !== `nav.${item.key}` ? label : humanise(item.key), icon: item.icon };
        })
        .filter(Boolean);
      return { title: t(group.title), items };
    }).filter((group) => group.items.length);
  }, [resources, can, t, isPlatform]);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (term.trim().length < 2) {
      setResults([]);
      return undefined;
    }
    let cancelled = false;
    const handle = setTimeout(async () => {
      const [students, staff] = await Promise.allSettled([
        api.get('/students', { q: term.trim(), page_size: 5 }),
        api.get('/staff', { q: term.trim(), page_size: 5 }),
      ]);
      if (cancelled) return;
      const hits = [];
      if (students.status === 'fulfilled') {
        for (const row of students.value.data || []) {
          hits.push({
            id: `s-${row.id}`,
            label: `${row.first_name} ${row.last_name}`,
            meta: `${row.admission_no || ''} · ${t('nav.students')}`,
            to: `/r/students?q=${encodeURIComponent(row.admission_no || `${row.first_name} ${row.last_name}`)}`,
          });
        }
      }
      if (staff.status === 'fulfilled') {
        for (const row of staff.value.data || []) {
          hits.push({
            id: `t-${row.id}`,
            label: `${row.first_name} ${row.last_name}`,
            meta: `${row.staff_no || row.role || ''} · ${t('nav.staff')}`,
            to: `/r/staff?q=${encodeURIComponent(`${row.first_name} ${row.last_name}`)}`,
          });
        }
      }
      setResults(hits.slice(0, 8));
    }, 260);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [term, t]);

  const activeTitle = useMemo(() => {
    if (location.pathname.startsWith('/r/')) {
      const key = location.pathname.slice(3);
      const def = resources[key];
      if (def) return def.label || humanise(key);
      return humanise(key);
    }
    for (const group of groups) {
      const match = group.items.find((item) => item.to === location.pathname);
      if (match) return match.label;
    }
    return t('app.name');
  }, [location.pathname, groups, resources, t]);

  const initials = `${session.user?.full_name || '?'}`
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  const onSchoolChange = async (event) => {
    const value = event.target.value;
    setSwitching(true);
    try {
      await switchSchool(value || null);
      navigate('/');
    } finally {
      setSwitching(false);
    }
  };

  const goSearch = (event) => {
    event.preventDefault();
    const value = term.trim();
    if (!value) return;
    setResults([]);
    navigate(`/r/students?q=${encodeURIComponent(value)}`);
  };

  return (
    <div className="app-shell">
      {open && <div className="sidebar-backdrop" onClick={() => setOpen(false)} role="presentation" />}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="sidebar-brand-mark">{(session.school?.name || 'S')[0].toUpperCase()}</div>
          <div className="sidebar-brand-text">
            <strong>{t('app.name')}</strong>
            <small>{session.school?.name || t('app.tagline')}</small>
          </div>
        </div>
        <nav className="sidebar-nav" aria-label={t('app.name')}>
          {groups.map((group) => (
            <div className="nav-group" key={group.title}>
              <div className="nav-group-title">{group.title}</div>
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  <span className="nav-icon">
                    <Icon name={item.icon} size={17} />
                  </span>
                  <span>{item.label}</span>
                  {item.to === '/notifications' && session.unread_notifications > 0 && (
                    <span className="nav-count">{session.unread_notifications}</span>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="user-chip">
            <div className="avatar">{initials}</div>
            <div className="user-chip-text">
              <strong>{session.user?.full_name}</strong>
              <small>{session.user?.role_name || session.user?.role_key}</small>
            </div>
            <button className="icon-button" style={{ background: 'transparent', borderColor: '#ffffff2b', color: 'inherit' }} onClick={signOut} title={t('action.signOut')} aria-label={t('action.signOut')}>
              <Icon name="logout" size={16} />
            </button>
          </div>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <button className="icon-button menu-toggle" onClick={() => setOpen((value) => !value)} aria-label={t('action.search')}>
            <Icon name="menu" size={18} />
          </button>
          <div>
            <h2>{activeTitle}</h2>
            <div className="muted">{session.school?.name || t('app.tagline')}</div>
          </div>
          <div className="topbar-spacer" />
          <form className="search-box" onSubmit={goSearch} role="search">
            <span className="search-icon">
              <Icon name="search" size={15} />
            </span>
            <input
              type="search"
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder={`${t('action.search')}…`}
              aria-label={t('action.search')}
            />
            {results.length > 0 && (
              <div className="search-results">
                {results.map((hit) => (
                  <button
                    type="button"
                    key={hit.id}
                    className="search-result"
                    onClick={() => {
                      setResults([]);
                      setTerm('');
                      navigate(hit.to);
                    }}
                  >
                    {hit.label}
                    <small>{hit.meta}</small>
                  </button>
                ))}
              </div>
            )}
          </form>
          {isPlatform && (session.schools || []).length > 0 && (
            <select
              value={getActiveSchool() || session.school?.id || ''}
              onChange={onSchoolChange}
              disabled={switching}
              aria-label={t('nav.schools')}
              style={{ width: 'auto', maxWidth: 190 }}
            >
              <option value="">{t('nav.schools')}</option>
              {session.schools.map((school) => (
                <option key={school.id} value={school.id}>
                  {school.name}
                </option>
              ))}
            </select>
          )}
          <select value={lang} onChange={(event) => setLang(event.target.value)} aria-label={t('login.language')} style={{ width: 'auto' }}>
            {LANGUAGES.map((language) => (
              <option key={language.code} value={language.code}>
                {language.label}
              </option>
            ))}
          </select>
          <button className="icon-button" onClick={() => navigate('/notifications')} aria-label={t('nav.notifications')}>
            <Icon name="bell" size={17} />
            {session.unread_notifications > 0 && <span className="dot" />}
          </button>
          <button className="icon-button" onClick={() => navigate('/profile')} aria-label={t('nav.profile')} title={session.user?.full_name}>
            <span className="avatar" style={{ width: 26, height: 26, fontSize: '0.66rem' }}>
              {initials}
            </span>
          </button>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
