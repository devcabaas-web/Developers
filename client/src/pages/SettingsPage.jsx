import { useCallback, useEffect, useRef, useState } from 'react';
import { api, downloadFile } from '../api.js';
import { useSession } from '../App.jsx';
import { bytes, dateTime, number } from '../format.js';
import { Card, Alert, Loading, Empty, Badge, StatCard } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

const FIELDS = ['name', 'email', 'phone', 'address', 'logo_url', 'motto', 'principal_name', 'currency', 'timezone'];

export default function SettingsPage() {
  const { session, t, notify, refresh } = useSession();
  const [profile, setProfile] = useState(null);
  const [stats, setStats] = useState(null);
  const [mailer, setMailer] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [restoreConfirm, setRestoreConfirm] = useState('');
  const fileRef = useRef(null);

  const canManage = session.permissions.includes('settings:manage');
  const canEdit = session.permissions.includes('settings:edit') || canManage;

  const load = useCallback(async () => {
    setError('');
    try {
      const [statsPayload, mailerPayload, sessionPayload] = await Promise.all([
        api.get('/backup/stats').catch(() => null),
        api.get('/mailer/status').catch(() => null),
        api.get('/auth/sessions').catch(() => ({ data: [] })),
      ]);
      setStats(statsPayload);
      setMailer(mailerPayload);
      setSessions(sessionPayload?.data || []);
    } catch (failure) {
      setError(failure.message);
    }
  }, []);

  useEffect(() => {
    const source = session.school || {};
    setProfile({
      name: source.name || '',
      email: source.email || '',
      phone: source.phone || '',
      address: source.address || '',
      logo_url: source.logo_url || '',
      motto: source.motto || '',
      principal_name: source.principal_name || '',
      currency: source.currency || 'USD',
      timezone: source.timezone || 'UTC',
    });
    load();
  }, [session.school, load]);

  const saveProfile = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload = await api.put('/settings/school', profile);
      notify(t('settings.profile_saved'));
      setNotice(`${t('settings.profile_saved')} · ${payload.school?.name || profile.name}`);
      await refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const downloadBackup = async () => {
    setError('');
    try {
      await downloadFile('/backup/download', `school-erp-backup-${Date.now()}.sql`);
      notify(t('settings.backup_downloaded'));
      load();
    } catch (failure) {
      setError(failure.message);
    }
  };

  const restore = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError(t('settings.restore_pick_file'));
      return;
    }
    if (restoreConfirm !== 'RESTORE') {
      setError(t('settings.restore_confirm_hint'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const sql = await file.text();
      const result = await api.post('/backup/restore', { sql, confirm: 'RESTORE' });
      setNotice(`${t('settings.restore_done')} · ${number(result.restored_statements)} statements, ${number(result.foreign_key_violations)} FK issues`);
      setRestoreConfirm('');
      if (fileRef.current) fileRef.current.value = '';
      await refresh();
      load();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const flushMail = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await api.post('/mailer/flush', {});
      setNotice(`${t('settings.mailer_flushed')} · sent ${result.sent ?? 0}, failed ${result.failed ?? 0}, queued ${result.queued ?? 0}`);
      load();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  if (!profile) return <Loading label={t('common.loading')} />;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t('nav.settings')}</h1>
          <div className="muted">{session.school ? session.school.name : t('schools.platform_view')}</div>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <div className="grid cols-2">
        <Card title={t('settings.school_profile')} subtitle={t('settings.school_profile_hint')}>
          <form className="form-grid" onSubmit={saveProfile}>
            {FIELDS.map((field) => (
              <div className={`field ${field === 'address' ? 'full' : ''}`} key={field}>
                <label htmlFor={`school-${field}`}>{t(`settings.field_${field}`)}</label>
                <input
                  id={`school-${field}`}
                  value={profile[field]}
                  disabled={!canEdit}
                  onChange={(event) => setProfile({ ...profile, [field]: event.target.value })}
                />
              </div>
            ))}
            {canEdit && (
              <div className="row" style={{ gridColumn: '1 / -1' }}>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? t('action.saving') : t('action.save')}
                </button>
              </div>
            )}
          </form>
        </Card>

        <div className="stack">
          <Card title={t('settings.system_status')} subtitle={t('settings.system_status_hint')}>
            <div className="kpi-inline">
              <div>
                <span className="muted small">{t('settings.database_size')}</span>
                <strong>{stats ? bytes(stats.database_bytes) : '—'}</strong>
              </div>
              <div>
                <span className="muted small">{t('settings.uploads')}</span>
                <strong>{stats ? number(stats.uploads) : '—'}</strong>
              </div>
              <div>
                <span className="muted small">{t('settings.last_backup')}</span>
                <strong>{stats?.last_backup_at ? dateTime(stats.last_backup_at) : t('common.none')}</strong>
              </div>
            </div>
            <div className="row" style={{ marginTop: 14 }}>
              <Badge tone={stats?.mailer_configured ? 'success' : 'warning'}>
                {stats?.mailer_configured ? t('settings.mailer_ready') : t('settings.mailer_local')}
              </Badge>
              {mailer && (
                <span className="muted small">
                  queued {mailer.queued} · sent {mailer.sent} · failed {mailer.failed}
                </span>
              )}
            </div>
            {canManage && (
              <div className="row" style={{ marginTop: 14 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={flushMail} disabled={busy}>
                  <Icon name="mail" size={14} /> {t('settings.flush_mail')}
                </button>
              </div>
            )}
          </Card>

          <Card title={t('settings.sessions')} subtitle={t('settings.sessions_hint')}>
            {!sessions.length ? (
              <Empty text={t('common.no_records')} />
            ) : (
              <ul className="list">
                {sessions.map((row) => (
                  <li className="list-item" key={row.id}>
                    <div>
                      <strong>{row.ip || '—'}</strong>
                      <div className="muted small">{(row.user_agent || '').slice(0, 70)}</div>
                    </div>
                    <span className="muted small">{dateTime(row.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <Card title={t('settings.backup')} subtitle={t('settings.backup_hint')}>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={downloadBackup} disabled={!canManage}>
              <Icon name="download" size={15} /> {t('settings.download_backup')}
            </button>
          </div>
          <div className="hint" style={{ marginTop: 10 }}>{t('settings.backup_note')}</div>
          {stats?.tables?.length ? (
            <div className="table-wrap" style={{ marginTop: 14 }}>
              <table>
                <thead>
                  <tr>
                    <th>{t('settings.table')}</th>
                    <th>{t('settings.rows')}</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.tables.slice(0, 14).map((row) => (
                    <tr key={row.table}>
                      <td>{row.table}</td>
                      <td>{number(row.rows)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </Card>

        <Card title={t('settings.restore')} subtitle={t('settings.restore_hint')}>
          <div className="field">
            <label htmlFor="restore-file">{t('settings.backup_file')}</label>
            <input id="restore-file" type="file" accept=".sql,text/plain" ref={fileRef} disabled={!canManage} />
          </div>
          <div className="field">
            <label htmlFor="restore-confirm">{t('settings.type_restore')}</label>
            <input
              id="restore-confirm"
              value={restoreConfirm}
              disabled={!canManage}
              placeholder="RESTORE"
              onChange={(event) => setRestoreConfirm(event.target.value.toUpperCase())}
            />
          </div>
          <Alert tone="warning">{t('settings.restore_warning')}</Alert>
          <button type="button" className="btn btn-danger" onClick={restore} disabled={!canManage || busy}>
            <Icon name="upload" size={15} /> {busy ? t('action.saving') : t('settings.restore_now')}
          </button>
        </Card>
      </div>
    </div>
  );
}
