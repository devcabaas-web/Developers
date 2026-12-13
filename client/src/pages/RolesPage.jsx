import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useSession } from '../App.jsx';
import { titleize } from '../format.js';
import { Card, Loading, Empty, Alert, Modal, Badge } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

export default function RolesPage() {
  const { session, t, notify, refresh } = useSession();
  const actions = session.actions || [];
  const catalog = session.permission_catalog || [];
  const [rows, setRows] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [draft, setDraft] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await api.get('/roles');
      setRows(payload.data || []);
      setSelectedId((current) => current || payload.data?.[0]?.id || '');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const selected = useMemo(() => rows.find((row) => row.id === selectedId) || null, [rows, selectedId]);

  useEffect(() => {
    setDraft(selected ? [...selected.permissions] : []);
  }, [selected]);

  const has = (permission) => draft.includes('*') || draft.includes(permission);

  const toggle = (permission) => {
    setDraft((current) => {
      if (current.includes('*')) return current;
      return current.includes(permission) ? current.filter((entry) => entry !== permission) : [...current, permission];
    });
  };

  const toggleModule = (module) => {
    const permissions = actions.map((action) => `${module}:${action}`);
    const allOn = permissions.every((permission) => has(permission));
    setDraft((current) => {
      if (current.includes('*')) return current;
      const without = current.filter((permission) => !permissions.includes(permission));
      return allOn ? without : [...without, ...permissions];
    });
  };

  const savePermissions = async () => {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      await api.patch(`/roles/${selected.id}`, { permissions: draft });
      notify(t('roles.saved'));
      await load();
      await refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const createRole = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const created = await api.post('/roles', {
        name: creating.name,
        key: creating.key || creating.name.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
        category: creating.category || 'custom',
        description: creating.description || null,
        permissions: creating.permissions || [],
      });
      setCreating(null);
      notify(t('roles.created'));
      await load();
      if (created?.data?.id) setSelectedId(created.data.id);
      await refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const removeRole = async (role) => {
    if (!window.confirm(`${t('action.delete')} ${role.name}?`)) return;
    setBusy(true);
    setError('');
    try {
      await api.delete(`/roles/${role.id}`);
      setSelectedId('');
      await load();
      await refresh();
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
          <h1>{t('nav.roles')}</h1>
          <div className="muted">{rows.length} {t('roles.count')}</div>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setCreating({ name: '', key: '', category: 'custom', description: '', permissions: [] })}
        >
          <Icon name="plus" size={15} /> {t('roles.new')}
        </button>
      </div>

      {error && <Alert>{error}</Alert>}

      {loading ? (
        <Loading label={t('common.loading')} />
      ) : (
        <div className="grid cols-3">
          <Card title={t('roles.title')} subtitle={t('roles.subtitle')}>
            {!rows.length ? (
              <Empty text={t('common.no_records')} />
            ) : (
              <div className="list">
                {rows.map((role) => (
                  <button
                    type="button"
                    key={role.id}
                    className={`list-item ${role.id === selectedId ? 'active' : ''}`}
                    onClick={() => setSelectedId(role.id)}
                  >
                    <div>
                      <strong>{role.name}</strong>
                      <div className="muted small">{titleize(role.category)} · {role.user_count} {t('roles.users')}</div>
                    </div>
                    <div className="row">
                      {role.is_system && <Badge tone="secondary">system</Badge>}
                      <Badge tone={role.permissions.includes('*') ? 'success' : 'default'}>
                        {role.permissions.includes('*') ? 'all' : role.permissions.length}
                      </Badge>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </Card>

          <Card
            className="span-2"
            title={selected ? selected.name : t('roles.permissions')}
            subtitle={selected?.description || t('roles.permission_hint')}
            actions={
              selected && (
                <div className="row">
                  {selected.editable && (
                    <>
                      <button type="button" className="btn btn-primary btn-sm" onClick={savePermissions} disabled={busy}>
                        {busy ? t('action.saving') : t('action.save')}
                      </button>
                      {!selected.is_system && (
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => removeRole(selected)} disabled={busy}>
                          {t('action.delete')}
                        </button>
                      )}
                    </>
                  )}
                </div>
              )
            }
          >
            {!selected ? (
              <Empty text={t('roles.select')} />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{t('roles.module')}</th>
                      {actions.map((action) => (
                        <th key={action} className="center">{titleize(action)}</th>
                      ))}
                      <th className="center">{t('common.all')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {catalog.map((entry) => {
                      const permissions = actions.map((action) => `${entry.module}:${action}`);
                      const allOn = permissions.every((permission) => has(permission));
                      return (
                        <tr key={entry.module}>
                          <td className="cell-strong">{titleize(entry.module)}</td>
                          {actions.map((action) => {
                            const permission = `${entry.module}:${action}`;
                            const granted = has(permission);
                            return (
                              <td key={permission} className="center">
                                <input
                                  type="checkbox"
                                  checked={granted}
                                  onChange={() => toggle(permission)}
                                  disabled={!selected.editable || draft.includes('*')}
                                  aria-label={`${entry.module} ${action}`}
                                />
                              </td>
                            );
                          })}
                          <td className="center">
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => toggleModule(entry.module)}
                              disabled={!selected.editable || draft.includes('*')}
                            >
                              {allOn ? '−' : '+'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {selected?.permissions.includes('*') && <p className="hint">This role has the platform wildcard permission.</p>}
          </Card>
        </div>
      )}

      {creating && (
        <Modal title={t('roles.new')} onClose={() => setCreating(null)} width={560}>
          <form className="form-grid" onSubmit={createRole}>
            <div className="field">
              <label htmlFor="r-name">{t('roles.name')}</label>
              <input id="r-name" required value={creating.name} onChange={(event) => setCreating({ ...creating, name: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="r-key">{t('roles.key')}</label>
              <input id="r-key" placeholder="auto" value={creating.key} onChange={(event) => setCreating({ ...creating, key: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="r-category">{t('roles.category')}</label>
              <input id="r-category" value={creating.category} onChange={(event) => setCreating({ ...creating, category: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="r-desc">{t('roles.description')}</label>
              <input id="r-desc" value={creating.description} onChange={(event) => setCreating({ ...creating, description: event.target.value })} />
            </div>
            <div className="row" style={{ gridColumn: '1 / -1' }}>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? t('action.saving') : t('action.save')}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setCreating(null)}>
                {t('action.cancel')}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
