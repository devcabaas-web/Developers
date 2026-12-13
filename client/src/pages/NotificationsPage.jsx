import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useSession } from '../App.jsx';
import { dateTime } from '../format.js';
import { Card, Alert, Loading, Empty, Badge } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

export default function NotificationsPage() {
  const { session, t, notify, refresh } = useSession();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await api.get('/notifications/mine');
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

  const markRead = async (ids) => {
    try {
      await api.post('/notifications/read', { ids });
      await load();
      await refresh();
    } catch (failure) {
      notify(failure.message, 'error');
    }
  };

  const unread = rows.filter((row) => !row.read_at);

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t('nav.notifications')}</h1>
          <div className="muted">
            {unread.length} {t('notifications.unread')} · {rows.length} {t('notifications.total')}
          </div>
        </div>
        <div className="row">
          <button type="button" className="btn btn-ghost" onClick={load}>
            <Icon name="refresh" size={15} /> {t('action.refresh')}
          </button>
          {unread.length > 0 && (
            <button type="button" className="btn btn-primary" onClick={() => markRead(unread.map((row) => row.id))}>
              <Icon name="check" size={15} /> {t('notifications.mark_all')}
            </button>
          )}
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      <Card>
        {loading ? (
          <Loading label={t('common.loading')} />
        ) : !rows.length ? (
          <Empty text={t('notifications.empty')} />
        ) : (
          <ul className="list">
            {rows.map((row) => (
              <li className={`list-item ${row.read_at ? '' : 'unread'}`} key={row.id}>
                <div>
                  <div className="row" style={{ gap: 8 }}>
                    <strong>{row.title}</strong>
                    <Badge tone={row.type === 'fee' ? 'warning' : row.type === 'attendance' ? 'danger' : 'info'}>
                      {row.type || 'info'}
                    </Badge>
                  </div>
                  <div className="muted small" style={{ marginTop: 4 }}>{row.body}</div>
                  <div className="muted small" style={{ marginTop: 6 }}>
                    {dateTime(row.created_at)} · {session.user?.locale || 'en'}
                  </div>
                </div>
                {!row.read_at && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => markRead([row.id])}>
                    {t('notifications.mark_read')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
