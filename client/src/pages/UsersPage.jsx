import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useSession } from '../App.jsx';
import { dateOnly, titleize } from '../format.js';
import { Card, Loading, Empty, Alert, Modal, Badge } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

const EMPTY = { full_name: '', email: '', phone: '', role_id: '', password: '', locale: 'en', status: 'active' };

export default function UsersPage() {
  const { session, t, notify, refresh } = useSession();
  const roles = session.roles || [];
  const [rows, setRows] = useState([]);
  const [query, setQuery] = useState('');
  const [roleId, setRoleId] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await api.get('/users', { query, role_id: roleId, status, page_size: 200 });
      setRows(payload.data || []);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  }, [query, roleId, status]);

  useEffect(() => {
    const timer = setTimeout(load, 200);
    return () => clearTimeout(timer);
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY, role_id: roles[0]?.id || '' });
  };

  const openEdit = (row) => {
    setEditing(row);
    setForm({
      full_name: row.full_name,
      email: row.email,
      phone: row.phone || '',
      role_id: row.role_id || '',
      password: '',
      locale: row.locale || 'en',
      status: row.status,
    });
  };

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (editing) {
        await api.patch(`/users/${editing.id}`, {
          full_name: form.full_name,
          email: form.email,
          phone: form.phone || null,
          role_id: form.role_id || null,
          locale: form.locale,
        });
        notify(t('users.updated'));
      } else {
        await api.post('/users', {
          full_name: form.full_name,
          email: form.email,
          phone: form.phone || null,
          role_id: form.role_id || null,
          password: form.password,
          locale: form.locale,
        });
        notify(t('users.created'));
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

  const toggleStatus = async (row) => {
    setBusy(true);
    setError('');
    try {
      await api.post(`/users/${row.id}/status`, { status: row.status === 'active' ? 'suspended' : 'active' });
      await load();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async (row) => {
    const password = window.prompt(`${t('users.reset_password')} — ${row.email}`);
    if (!password) return;
    setBusy(true);
    try {
      await api.post(`/users/${row.id}/reset-password`, { password });
      notify(t('users.password_reset'));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row) => {
    if (!window.confirm(`${t('action.delete')} ${row.email}?`)) return;
    setBusy(true);
    try {
      await api.delete(`/users/${row.id}`);
      await load();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t('nav.users')}</h1>
          <div className="muted">{rows.length} {t('users.count')}</div>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Icon name="plus" size={15} /> {t('users.new')}
        </button>
      </div>

      {error && <Alert>{error}</Alert>}

      <Card
        title={t('nav.users')}
        actions={
          <div className="row wrap">
            <input type="search" placeholder={t('action.search')} value={query} onChange={(event) => setQuery(event.target.value)} />
            <select value={roleId} onChange={(event) => setRoleId(event.target.value)}>
              <option value="">{t('users.all_roles')}</option>
              {roles.map((role) => (
                <option key={role.id} value={role.id}>{role.name}</option>
              ))}
            </select>
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">{t('users.all_status')}</option>
              <option value="active">active</option>
              <option value="suspended">suspended</option>
            </select>
          </div>
        }
      >
        {loading ? (
          <Loading label={t('common.loading')} />
        ) : !rows.length ? (
          <Empty text={t('common.no_records')} />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('users.name')}</th>
                  <th>{t('users.email')}</th>
                  <th>{t('users.role')}</th>
                  <th>{t('users.status')}</th>
                  <th>{t('users.last_login')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="cell-strong">
                      {row.full_name}
                      <div className="muted small">{row.phone || '—'}</div>
                    </td>
                    <td>{row.email}</td>
                    <td>{row.role_name || <span className="muted">—</span>}</td>
                    <td>
                      <Badge tone={row.status === 'active' ? 'success' : 'danger'}>{row.status}</Badge>
                    </td>
                    <td className="muted small">{row.last_login_at ? dateOnly(row.last_login_at) : '—'}</td>
                    <td className="cell-actions">
                      <button type="button" className="icon-button" title={t('action.edit')} onClick={() => openEdit(row)}>
                        <Icon name="edit" size={15} />
                      </button>
                      <button type="button" className="icon-button" title={t('users.reset_password')} onClick={() => resetPassword(row)}>
                        <Icon name="key" size={15} />
                      </button>
                      <button type="button" className="icon-button" title={t('users.toggle')} onClick={() => toggleStatus(row)} disabled={busy}>
                        <Icon name={row.status === 'active' ? 'lock' : 'unlock'} size={15} />
                      </button>
                      <button type="button" className="icon-button danger" title={t('action.delete')} onClick={() => remove(row)} disabled={busy}>
                        <Icon name="trash" size={15} />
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
        <Modal title={editing ? t('action.edit') : t('users.new')} onClose={() => setForm(null)} width={640}>
          <form className="form-grid" onSubmit={save}>
            <div className="field">
              <label htmlFor="u-name">{t('users.name')}</label>
              <input id="u-name" required value={form.full_name} onChange={(event) => setForm({ ...form, full_name: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="u-email">{t('users.email')}</label>
              <input id="u-email" type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="u-phone">{t('users.phone')}</label>
              <input id="u-phone" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="u-role">{t('users.role')}</label>
              <select id="u-role" value={form.role_id} onChange={(event) => setForm({ ...form, role_id: event.target.value })}>
                <option value="">—</option>
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>{role.name}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="u-locale">{t('users.language')}</label>
              <select id="u-locale" value={form.locale} onChange={(event) => setForm({ ...form, locale: event.target.value })}>
                <option value="en">English</option>
                <option value="so">Soomaali</option>
                <option value="ar">العربية</option>
              </select>
            </div>
            {!editing && (
              <div className="field">
                <label htmlFor="u-password">{t('users.password')}</label>
                <input id="u-password" type="password" required minLength={8} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
                <div className="hint">Minimum 8 characters</div>
              </div>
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
