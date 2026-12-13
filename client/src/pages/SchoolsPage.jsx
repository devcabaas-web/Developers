import { useCallback, useEffect, useState } from 'react';
import { api, setActiveSchool } from '../api.js';
import { useSession } from '../App.jsx';
import { money, number, dateOnly } from '../format.js';
import { Card, Loading, Empty, Alert, Modal, Badge } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

const EMPTY = {
  name: '',
  code: '',
  email: '',
  phone: '',
  address: '',
  motto: '',
  currency: 'USD',
  timezone: 'UTC',
  admin_name: '',
  admin_email: '',
  admin_password: '',
};

export default function SchoolsPage() {
  const { session, t, notify, refresh } = useSession();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await api.get('/schools');
      setRows(payload.data || []);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (editing) {
        await api.patch(`/schools/${editing.id}`, {
          name: form.name,
          email: form.email || null,
          phone: form.phone || null,
          address: form.address || null,
          motto: form.motto || null,
          currency: form.currency,
          timezone: form.timezone,
        });
        notify(t('schools.updated'));
      } else {
        await api.post('/schools', form);
        notify(t('schools.created'));
      }
      setForm(null);
      setEditing(null);
      await load();
      await refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const enterSchool = async (school) => {
    setActiveSchool(school.id);
    await refresh();
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t('nav.schools')}</h1>
          <div className="muted">{rows.length} {t('schools.count')} · {t('schools.platform_hint')}</div>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setActiveSchool('');
              refresh();
            }}
          >
            {t('schools.platform_view')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setEditing(null);
              setForm({ ...EMPTY });
            }}
          >
            <Icon name="plus" size={15} /> {t('schools.new')}
          </button>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      <Card title={t('nav.schools')} subtitle={session.school ? `${t('schools.active')}: ${session.school.name}` : undefined}>
        {loading ? (
          <Loading label={t('common.loading')} />
        ) : !rows.length ? (
          <Empty text={t('common.no_records')} />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('schools.name')}</th>
                  <th>{t('schools.code')}</th>
                  <th>{t('nav.students')}</th>
                  <th>{t('nav.staff')}</th>
                  <th>{t('nav.users')}</th>
                  <th>{t('schools.revenue')}</th>
                  <th>{t('users.status')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="cell-strong">
                      {row.name}
                      <div className="muted small">{row.email || '—'}</div>
                    </td>
                    <td>{row.code}</td>
                    <td>{number(row.students)}</td>
                    <td>{number(row.staff)}</td>
                    <td>{number(row.users)}</td>
                    <td>{money(row.revenue, row.currency)}</td>
                    <td>
                      <Badge tone={row.status === 'active' ? 'success' : 'danger'}>{row.status}</Badge>
                    </td>
                    <td className="cell-actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => enterSchool(row)}>
                        {t('schools.enter')}
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        title={t('action.edit')}
                        onClick={() => {
                          setEditing(row);
                          setForm({
                            ...EMPTY,
                            name: row.name,
                            code: row.code,
                            email: row.email || '',
                            phone: row.phone || '',
                            address: row.address || '',
                            motto: row.motto || '',
                            currency: row.currency || 'USD',
                            timezone: row.timezone || 'UTC',
                          });
                        }}
                      >
                        <Icon name="edit" size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {form && (
        <Modal title={editing ? t('action.edit') : t('schools.new')} onClose={() => setForm(null)} width={720}>
          <form className="form-grid" onSubmit={save}>
            <div className="field">
              <label htmlFor="s-name">{t('schools.name')}</label>
              <input id="s-name" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="s-code">{t('schools.code')}</label>
              <input
                id="s-code"
                required
                disabled={Boolean(editing)}
                value={form.code}
                onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })}
              />
            </div>
            <div className="field">
              <label htmlFor="s-email">{t('users.email')}</label>
              <input id="s-email" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="s-phone">{t('users.phone')}</label>
              <input id="s-phone" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="s-currency">{t('schools.currency')}</label>
              <input id="s-currency" value={form.currency} onChange={(event) => setForm({ ...form, currency: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="s-tz">{t('schools.timezone')}</label>
              <input id="s-tz" value={form.timezone} onChange={(event) => setForm({ ...form, timezone: event.target.value })} />
            </div>
            <div className="field full">
              <label htmlFor="s-address">{t('schools.address')}</label>
              <input id="s-address" value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} />
            </div>
            <div className="field full">
              <label htmlFor="s-motto">{t('schools.motto')}</label>
              <input id="s-motto" value={form.motto} onChange={(event) => setForm({ ...form, motto: event.target.value })} />
            </div>
            {!editing && (
              <>
                <div className="field">
                  <label htmlFor="s-admin">{t('schools.admin_name')}</label>
                  <input id="s-admin" required value={form.admin_name} onChange={(event) => setForm({ ...form, admin_name: event.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="s-admin-email">{t('schools.admin_email')}</label>
                  <input id="s-admin-email" type="email" required value={form.admin_email} onChange={(event) => setForm({ ...form, admin_email: event.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="s-admin-pass">{t('users.password')}</label>
                  <input
                    id="s-admin-pass"
                    type="password"
                    required
                    minLength={8}
                    value={form.admin_password}
                    onChange={(event) => setForm({ ...form, admin_password: event.target.value })}
                  />
                  <div className="hint">Minimum 8 characters; the administrator must change it after first sign-in.</div>
                </div>
              </>
            )}
            <div className="row" style={{ gridColumn: '1 / -1' }}>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? t('action.saving') : t('action.save')}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>
                {t('action.cancel')}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
