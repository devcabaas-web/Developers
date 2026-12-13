import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useSession } from '../App.jsx';
import { number, percent, dateOnly } from '../format.js';
import { Card, Loading, Empty, Alert, StatCard } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

const STATUSES = ['present', 'absent', 'late', 'excused'];

export default function AttendancePage() {
  const { session, t, can, notify } = useSession();
  const classes = session.lookups?.classes || [];
  const [classId, setClassId] = useState(classes[0]?.id || '');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [register, setRegister] = useState(null);
  const [marks, setMarks] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const canSave = can('attendance', 'create') || can('attendance', 'edit');

  const load = useCallback(async () => {
    if (!classId) return;
    setLoading(true);
    setError('');
    try {
      const payload = await api.get('/attendance/register', { class_id: classId, date });
      setRegister(payload);
      const next = {};
      for (const student of payload.students || []) {
        next[student.id] = { status: student.status || 'present', note: student.note || '' };
      }
      setMarks(next);
    } catch (failure) {
      setError(failure.message);
      setRegister(null);
    } finally {
      setLoading(false);
    }
  }, [classId, date]);

  useEffect(() => {
    load();
  }, [load]);

  const summary = useMemo(() => {
    const counts = { present: 0, absent: 0, late: 0, excused: 0 };
    for (const entry of Object.values(marks)) {
      if (counts[entry.status] !== undefined) counts[entry.status] += 1;
    }
    const total = Object.keys(marks).length;
    return { ...counts, total, rate: total ? Math.round(((counts.present + counts.late) * 1000) / total) / 10 : 0 };
  }, [marks]);

  const save = async () => {
    if (!register) return;
    setSaving(true);
    setError('');
    try {
      await api.post('/attendance/bulk', {
        class_id: classId,
        date,
        records: Object.entries(marks).map(([studentId, entry]) => ({
          student_id: studentId,
          status: entry.status,
          note: entry.note || null,
        })),
      });
      notify(t('attendance.saved'));
      await load();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  };

  const setAll = (status) => {
    setMarks((current) => {
      const next = {};
      for (const [key, value] of Object.entries(current)) next[key] = { ...value, status };
      return next;
    });
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t('nav.attendance')}</h1>
          <div className="muted">{register?.class?.name ? `${register.class.name} · ${dateOnly(date)}` : t('attendance.summary')}</div>
        </div>
        <div className="row wrap">
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="att-class">{t('attendance.class')}</label>
            <select id="att-class" value={classId} onChange={(event) => setClassId(event.target.value)}>
              <option value="">—</option>
              {classes.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="att-date">{t('attendance.date')}</label>
            <input id="att-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </div>
          <button type="button" className="btn btn-ghost" onClick={() => setAll('present')} disabled={!register}>
            {t('attendance.present')} — {t('common.all').toLowerCase()}
          </button>
          {canSave && (
            <button type="button" className="btn btn-primary" onClick={save} disabled={!register || saving}>
              <Icon name="check" size={15} /> {saving ? t('action.saving') : t('action.save')}
            </button>
          )}
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      <div className="grid cols-4">
        <StatCard label={t('attendance.present')} value={number(summary.present)} icon="check" tone="success" />
        <StatCard label={t('attendance.absent')} value={number(summary.absent)} icon="close" tone="danger" />
        <StatCard label={t('attendance.late')} value={number(summary.late)} icon="clock" tone="warning" />
        <StatCard label="Rate" value={percent(summary.rate)} icon="analytics" tone="primary" foot={`${number(summary.total)} ${t('nav.students').toLowerCase()}`} />
      </div>

      <Card title={t('nav.students')} subtitle={t('attendance.summary')}>
        {loading ? (
          <Loading label={t('common.loading')} />
        ) : !register || !register.students?.length ? (
          <Empty text="Select a class with enrolled students" />
        ) : (
          <div className="stack">
            {register.students.map((student) => {
              const entry = marks[student.id] || { status: 'present', note: '' };
              return (
                <div className="att-row" key={student.id}>
                  <div className="att-name">
                    <strong>{student.name}</strong>
                    <div className="muted small">{student.admission_no}</div>
                  </div>
                  <div className="segmented">
                    {STATUSES.map((status) => (
                      <button
                        key={status}
                        type="button"
                        className={`tab ${entry.status === status ? `active ${status}` : ''}`}
                        onClick={() => setMarks((current) => ({ ...current, [student.id]: { ...entry, status } }))}
                        disabled={!canSave}
                      >
                        {t(`attendance.${status}`)}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    placeholder={t('attendance.note')}
                    value={entry.note}
                    onChange={(event) => setMarks((current) => ({ ...current, [student.id]: { ...entry, note: event.target.value } }))}
                    disabled={!canSave}
                    style={{ maxWidth: 240 }}
                  />
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
