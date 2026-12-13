import { useState } from 'react';
import { api } from '../api.js';
import { useSession } from '../App.jsx';
import { LANGUAGES } from '../i18n.js';
import { dateTime, titleize } from '../format.js';
import { Card, Alert, Badge } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

export default function ProfilePage() {
  const { session, t, notify, refresh } = useSession();
  const user = session.user || {};
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const changePassword = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    if (passwords.next !== passwords.confirm) {
      setError(t('profile.mismatch'));
      return;
    }
    setBusy(true);
    try {
      await api.post('/auth/change-password', {
        current_password: passwords.current,
        new_password: passwords.next,
      });
      setPasswords({ current: '', next: '', confirm: '' });
      setNotice(t('profile.password_changed'));
      notify(t('profile.password_changed'));
      await refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const setLocale = async (locale) => {
    try {
      await api.put('/auth/locale', { locale });
      await refresh();
    } catch (failure) {
      notify(failure.message, 'error');
    }
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t('nav.profile')}</h1>
          <div className="muted">{user.email}</div>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <div className="grid cols-2">
        <Card title={t('profile.account')} subtitle={t('profile.account_hint')}>
          <div className="kpi-inline">
            <div>
              <span className="muted small">{t('profile.name')}</span>
              <strong>{user.full_name}</strong>
            </div>
            <div>
              <span className="muted small">{t('profile.role')}</span>
              <strong>{titleize(user.role_key || user.role)}</strong>
            </div>
            <div>
              <span className="muted small">{t('profile.status')}</span>
              <Badge tone={user.status === 'active' ? 'success' : 'danger'}>{user.status}</Badge>
            </div>
            <div>
              <span className="muted small">{t('profile.last_login')}</span>
              <strong>{user.last_login_at ? dateTime(user.last_login_at) : '—'}</strong>
            </div>
            <div>
              <span className="muted small">{t('profile.school')}</span>
              <strong>{session.school?.name || t('schools.platform_view')}</strong>
            </div>
          </div>
          <div className="field" style={{ marginTop: 16 }}>
            <label>{t('profile.language')}</label>
            <div className="row">
              {LANGUAGES.map((language) => (
                <button
                  key={language.code}
                  type="button"
                  className={`btn btn-sm ${session.lang === language.code ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setLocale(language.code)}
                >
                  {language.label}
                </button>
              ))}
            </div>
          </div>
        </Card>

        <Card title={t('profile.security')} subtitle={t('profile.security_hint')}>
          <form className="form-grid" onSubmit={changePassword}>
            <div className="field full">
              <label htmlFor="current-password">{t('profile.current_password')}</label>
              <input
                id="current-password"
                type="password"
                required
                autoComplete="current-password"
                value={passwords.current}
                onChange={(event) => setPasswords({ ...passwords, current: event.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="new-password">{t('profile.new_password')}</label>
              <input
                id="new-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={passwords.next}
                onChange={(event) => setPasswords({ ...passwords, next: event.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="confirm-password">{t('profile.confirm_password')}</label>
              <input
                id="confirm-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={passwords.confirm}
                onChange={(event) => setPasswords({ ...passwords, confirm: event.target.value })}
              />
            </div>
            <div className="row" style={{ gridColumn: '1 / -1' }}>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                <Icon name="lock" size={15} /> {busy ? t('action.saving') : t('profile.update_password')}
              </button>
            </div>
          </form>
          <div className="hint" style={{ marginTop: 10 }}>{t('profile.password_hint')}</div>
        </Card>
      </div>
    </div>
  );
}
