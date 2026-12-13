import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, setCsrf } from '../api.js';
import { useSession } from '../App.jsx';
import { LANGUAGES } from '../i18n.js';
import Icon from '../components/Icon.jsx';

export default function Login() {
  const { t, refresh, lang, setLang } = useSession();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = await api.post('/auth/login', { email: email.trim(), password });
      setCsrf(data.csrf);
      const next = await refresh();
      if (!next?.user) {
        setError(t('login.error'));
        return;
      }
      navigate('/', { replace: true });
    } catch (failure) {
      setError(failure.status === 429 ? failure.message : t('login.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-hero">
        <div className="login-brand">
          <div className="login-brand-mark">
            <Icon name="schools" size={26} />
          </div>
          <div>
            <strong>{t('app.name')}</strong>
            <div className="muted">{t('app.tagline')}</div>
          </div>
        </div>
        <div>
          <h1 style={{ fontSize: '2.1rem', lineHeight: 1.2, margin: '0 0 0.6rem' }}>{t('login.title')}</h1>
          <p className="muted" style={{ maxWidth: 420 }}>
            {t('login.subtitle')}
          </p>
        </div>
        <div className="login-features">
          {[
            { icon: 'students', text: t('login.feature1') },
            { icon: 'analytics', text: t('login.feature2') },
            { icon: 'shield', text: t('login.feature3') },
          ].map((feature) => (
            <div className="login-feature" key={feature.text}>
              <span className="stat-icon primary">
                <Icon name={feature.icon} size={16} />
              </span>
              <span>{feature.text}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="login-panel">
        <div className="login-lang">
          <select value={lang} onChange={(event) => setLang(event.target.value)} aria-label={t('login.language')}>
            {LANGUAGES.map((language) => (
              <option key={language.code} value={language.code}>
                {language.label}
              </option>
            ))}
          </select>
        </div>
        <form className="login-card" onSubmit={submit}>
          <div>
            <h2 style={{ margin: 0 }}>{t('app.name')}</h2>
            <div className="muted small">{t('login.subtitle')}</div>
          </div>
          {error && <div className="alert error">{error}</div>}
          <div className="field">
            <label htmlFor="login-email">{t('login.email')}</label>
            <input
              id="login-email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="login-password">{t('login.password')}</label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? t('action.saving') : t('login.submit')}
          </button>
          <div className="demo-hint">
            <Icon name="shield" size={14} />
            <span>{t('login.demo')}</span>
          </div>
        </form>
      </div>
    </div>
  );
}
