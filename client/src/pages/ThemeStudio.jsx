import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useSession } from '../App.jsx';
import { applyTheme, COLOR_KEYS, FONT_STACKS } from '../theme.js';
import { Card, Alert, Loading } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

const TYPOGRAPHY_KEYS = ['fontFamily', 'headingFont', 'bodyFont', 'dashboardFont', 'tableFont', 'buttonFont'];

const LABELS = {
  primary: 'Primary',
  secondary: 'Secondary',
  accent: 'Accent',
  sidebar: 'Sidebar',
  header: 'Header',
  background: 'Background',
  card: 'Card',
  text: 'Text',
  muted: 'Muted text',
  border: 'Border',
  button: 'Button',
  buttonText: 'Button text',
  success: 'Success',
  warning: 'Warning',
  error: 'Error',
  info: 'Info',
};

export default function ThemeStudio() {
  const { session, t, notify, setTheme } = useSession();
  const [draft, setDraft] = useState(session.theme);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const fonts = useMemo(() => Object.keys(FONT_STACKS || {}), []);
  const presets = useMemo(() => {
    const raw = session.presets;
    if (!raw) return [];
    return Array.isArray(raw) ? raw : Object.values(raw);
  }, [session.presets]);

  useEffect(() => {
    if (draft) applyTheme(draft);
  }, [draft]);

  useEffect(() => () => applyTheme(session.theme), [session.theme]);

  const patch = (section, key, value) => {
    setDraft((current) => ({ ...current, [section]: { ...current[section], [key]: value } }));
  };

  const applyPreset = (preset) => {
    setDraft((current) => ({
      ...current,
      name: preset.name,
      mode: preset.mode || current.mode,
      colors: { ...current.colors, ...preset.colors },
      typography: { ...current.typography, ...preset.typography },
    }));
  };

  const toggleMode = (mode) => {
    const base = presets.find((preset) => preset.mode === mode);
    if (base) {
      applyPreset(base);
      return;
    }
    setDraft((current) => ({ ...current, mode }));
  };

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const payload = await api.put('/settings/theme', { theme: draft });
      const saved = payload?.theme || payload?.data || draft;
      setTheme(saved);
      notify(t('theme.saved'));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!window.confirm(t('theme.reset_confirm'))) return;
    setBusy(true);
    setError('');
    try {
      const payload = await api.post('/settings/theme/reset', {});
      const restored = payload?.theme || payload?.data || session.default_theme;
      setDraft(restored);
      setTheme(restored);
      notify(t('theme.reset_done'));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  if (!draft) return <Loading label={t('common.loading')} />;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t('nav.theme')}</h1>
          <div className="muted">{t('theme.subtitle')}</div>
        </div>
        <div className="row">
          <button type="button" className="btn btn-ghost" onClick={reset} disabled={busy}>
            <Icon name="refresh" size={15} /> {t('theme.reset')}
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
            <Icon name="check" size={15} /> {busy ? t('action.saving') : t('theme.save')}
          </button>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      <div className="grid cols-3">
        <Card title={t('theme.presets')} subtitle={t('theme.preset_hint')}>
          <div className="chip-list">
            {presets.map((preset) => (
              <button
                key={preset.key || preset.name}
                type="button"
                className={`preset ${draft.name === preset.name ? 'active' : ''}`}
                onClick={() => applyPreset(preset)}
              >
                <span className="swatches">
                  {['primary', 'secondary', 'accent', 'sidebar'].map((key) => (
                    <span key={key} style={{ background: preset.colors?.[key] || '#ccc' }} />
                  ))}
                </span>
                <span>{preset.name}</span>
                <span className="muted small">{preset.mode}</span>
              </button>
            ))}
          </div>
          <div className="row" style={{ marginTop: 16 }}>
            <button type="button" className={`btn btn-sm ${draft.mode === 'light' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => toggleMode('light')}>
              <Icon name="sun" size={14} /> {t('theme.light')}
            </button>
            <button type="button" className={`btn btn-sm ${draft.mode === 'dark' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => toggleMode('dark')}>
              <Icon name="moon" size={14} /> {t('theme.dark')}
            </button>
          </div>
        </Card>

        <Card title={t('theme.colors')} subtitle={t('theme.colors_hint')} className="span-2">
          <div className="color-grid">
            {COLOR_KEYS.map((key) => (
              <label className="color-field" key={key}>
                <input
                  type="color"
                  value={draft.colors?.[key] || '#000000'}
                  onChange={(event) => patch('colors', key, event.target.value)}
                />
                <span>
                  {LABELS[key] || key}
                  <code>{draft.colors?.[key]}</code>
                </span>
              </label>
            ))}
          </div>
        </Card>

        <Card title={t('theme.typography')} subtitle={t('theme.typography_hint')} className="span-2">
          <div className="form-grid">
            {TYPOGRAPHY_KEYS.map((key) => (
              <div className="field" key={key}>
                <label htmlFor={`font-${key}`}>{t(`theme.font_${key}`)}</label>
                <select
                  id={`font-${key}`}
                  value={draft.typography?.[key] || fonts[0] || 'Inter'}
                  onChange={(event) => patch('typography', key, event.target.value)}
                >
                  {fonts.map((font) => (
                    <option key={font} value={font}>{font}</option>
                  ))}
                </select>
              </div>
            ))}
            <div className="field">
              <label htmlFor="font-size">{t('theme.base_size')}</label>
              <input
                id="font-size"
                type="number"
                min="12"
                max="20"
                step="0.5"
                value={draft.typography?.baseSize ?? 15}
                onChange={(event) => patch('typography', 'baseSize', Number(event.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="font-heading-weight">{t('theme.heading_weight')}</label>
              <select
                id="font-heading-weight"
                value={String(draft.typography?.headingWeight ?? 700)}
                onChange={(event) => patch('typography', 'headingWeight', Number(event.target.value))}
              >
                {[500, 600, 700, 800].map((weight) => (
                  <option key={weight} value={weight}>{weight}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="font-body-weight">{t('theme.body_weight')}</label>
              <select
                id="font-body-weight"
                value={String(draft.typography?.bodyWeight ?? 400)}
                onChange={(event) => patch('typography', 'bodyWeight', Number(event.target.value))}
              >
                {[300, 400, 500, 600].map((weight) => (
                  <option key={weight} value={weight}>{weight}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="font-spacing">{t('theme.letter_spacing')}</label>
              <input
                id="font-spacing"
                type="number"
                min="-0.5"
                max="1.5"
                step="0.05"
                value={draft.typography?.letterSpacing ?? 0}
                onChange={(event) => patch('typography', 'letterSpacing', Number(event.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="font-line-height">{t('theme.line_height')}</label>
              <input
                id="font-line-height"
                type="number"
                min="1.1"
                max="2"
                step="0.05"
                value={draft.typography?.lineHeight ?? 1.55}
                onChange={(event) => patch('typography', 'lineHeight', Number(event.target.value))}
              />
            </div>
          </div>
        </Card>

        <Card title={t('theme.preview')} subtitle={t('theme.preview_hint')}>
          <div className="theme-preview">
            <div className="tp-sidebar" style={{ background: draft.colors?.sidebar }}>
              <span style={{ background: draft.colors?.primary }} />
              <span style={{ background: draft.colors?.secondary }} />
              <span style={{ background: draft.colors?.accent }} />
            </div>
            <div className="tp-body" style={{ background: draft.colors?.background }}>
              <div className="tp-card" style={{ background: draft.colors?.card, borderColor: draft.colors?.border }}>
                <strong style={{ color: draft.colors?.text, fontFamily: FONT_STACKS[draft.typography?.headingFont] }}>
                  {session.school?.name || t('app.name')}
                </strong>
                <p style={{ color: draft.colors?.muted, fontFamily: FONT_STACKS[draft.typography?.bodyFont] }}>
                  {t('theme.preview_text')}
                </p>
                <div className="row">
                  <span className="tp-btn" style={{ background: draft.colors?.button, color: draft.colors?.buttonText }}>
                    {t('action.save')}
                  </span>
                  <span className="tp-btn" style={{ background: draft.colors?.success, color: '#fff' }}>
                    {t('attendance.present')}
                  </span>
                  <span className="tp-btn" style={{ background: draft.colors?.error, color: '#fff' }}>
                    {t('attendance.absent')}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
