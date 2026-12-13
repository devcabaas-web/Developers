import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useSession } from '../App.jsx';
import { money, number, percent, dateOnly } from '../format.js';
import { Card, StatCard, Bars, Loading, Empty, Alert, Progress } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

function isoDaysAgo(days) {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

export default function AnalyticsPage() {
  const { session, t } = useSession();
  const [from, setFrom] = useState(isoDaysAgo(180));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async (rangeFrom = from, rangeTo = to) => {
    setBusy(true);
    setError('');
    try {
      const payload = await api.get('/analytics', { from: rangeFrom, to: rangeTo });
      setData(payload);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currency = session.school?.currency || 'USD';
  const summary = data?.summary || {};

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t('analytics.title')}</h1>
          <div className="muted">{t('analytics.subtitle')}</div>
        </div>
        <form
          className="row wrap"
          onSubmit={(event) => {
            event.preventDefault();
            load();
          }}
        >
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="analytics-from">From</label>
            <input id="analytics-from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="analytics-to">To</label>
            <input id="analytics-to" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            <Icon name="filter" size={15} /> {t('action.apply')}
          </button>
        </form>
      </div>

      {error && <Alert>{error}</Alert>}
      {!data ? (
        <Loading label={t('app.loading')} />
      ) : (
        <>
          <div className="grid cols-4">
            <StatCard label={t('dash.revenue')} value={money(summary.revenue, currency)} icon="finance" tone="success" foot={`${dateOnly(data.range?.from)} → ${dateOnly(data.range?.to)}`} />
            <StatCard label="Expenses" value={money(summary.expenses, currency)} icon="wallet" tone="warning" foot={`Net ${money(summary.net, currency)}`} />
            <StatCard label={t('dash.outstanding')} value={money(summary.outstanding, currency)} icon="finance" tone="danger" foot="Unpaid student balances" />
            <StatCard label={t('dash.performance')} value={percent(summary.average_percent)} icon="analytics" foot={`Attendance ${percent(summary.attendance_rate)}`} />
          </div>

          <div className="grid cols-2">
            <Card title={t('analytics.monthly')} subtitle="Fee collection">
              {data.revenue?.length ? (
                <Bars items={data.revenue.map((row) => ({ label: row.month, value: Number(row.amount) }))} format={(value) => money(value, currency)} />
              ) : (
                <Empty text="No payments in this range" />
              )}
            </Card>
            <Card title="Expenses by month">
              {data.expenses?.length ? (
                <Bars items={data.expenses.map((row) => ({ label: row.month, value: Number(row.amount) }))} format={(value) => money(value, currency)} />
              ) : (
                <Empty text="No expenses in this range" />
              )}
            </Card>
          </div>

          <div className="grid cols-2">
            <Card title="Attendance analytics" subtitle="Present + late per day">
              {data.attendance_daily?.length ? (
                <Bars
                  items={data.attendance_daily.slice(-20).map((row) => ({
                    label: String(row.date).slice(5),
                    value: Number(row.present) + Number(row.absent),
                  }))}
                  format={(value) => number(value)}
                />
              ) : (
                <Empty text="No attendance in this range" />
              )}
            </Card>
            <Card title="Academic performance by class">
              {data.classes?.length ? (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>{t('nav.academics')}</th>
                        <th>{t('nav.students')}</th>
                        <th>{t('dash.performance')}</th>
                        <th>Attendance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.classes.map((row) => (
                        <tr key={row.id}>
                          <td className="cell-strong">{row.name}</td>
                          <td>{number(row.students)}</td>
                          <td>
                            <div className="row" style={{ gap: '0.5rem' }}>
                              <Progress value={Number(row.average) || 0} />
                              <span className="small">{percent(row.average)}</span>
                            </div>
                          </td>
                          <td>{percent(row.attendance)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty text="No classes recorded" />
              )}
            </Card>
          </div>

          <div className="grid cols-2">
            <Card title="Subject performance">
              {data.subject_performance?.length ? (
                <div className="list">
                  {data.subject_performance.map((row) => (
                    <div className="list-item" key={row.subject}>
                      <div className="grow">
                        <strong>{row.subject}</strong>
                        <Progress value={Number(row.average) || 0} />
                      </div>
                      <span className="badge muted">{percent(row.average)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty text="No marks recorded yet" />
              )}
            </Card>
            <Card title="Enrollment & grades">
              <div className="stack">
                <div className="chip-list">
                  {(data.gender || []).map((row) => (
                    <span className="badge secondary" key={row.gender}>
                      {row.gender} · {number(row.count)}
                    </span>
                  ))}
                </div>
                <div className="chip-list">
                  {(data.grade_distribution || []).map((row) => (
                    <span className="badge muted" key={row.grade}>
                      {row.grade} · {number(row.count)}
                    </span>
                  ))}
                </div>
                {(data.expenses_by_category || []).length > 0 && (
                  <div className="list">
                    {data.expenses_by_category.map((row) => (
                      <div className="list-item" key={row.category}>
                        <span>{row.category}</span>
                        <span className="badge warning">{money(row.amount, currency)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
