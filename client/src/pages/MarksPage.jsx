import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useSession } from '../App.jsx';
import { number, titleize } from '../format.js';
import { Card, Loading, Empty, Alert, Badge } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

export default function MarksPage() {
  const { session, t, notify } = useSession();
  const exams = session.lookups?.exams || [];
  const classes = session.lookups?.classes || [];
  const [examId, setExamId] = useState(exams[0]?.id || '');
  const [classId, setClassId] = useState(classes[0]?.id || '');
  const [examSubjects, setExamSubjects] = useState([]);
  const [examSubjectId, setExamSubjectId] = useState('');
  const [sheet, setSheet] = useState(null);
  const [entries, setEntries] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    api
      .get('/exam_subjects', { page_size: 200 })
      .then((payload) => {
        if (alive) setExamSubjects(payload.data || []);
      })
      .catch(() => {
        if (alive) setExamSubjects([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  const options = useMemo(
    () =>
      examSubjects.filter((row) => (!examId || row.exam_id === examId) && (!classId || row.class_id === classId)),
    [examSubjects, examId, classId],
  );

  useEffect(() => {
    setExamSubjectId(options[0]?.id || '');
  }, [options]);

  const load = useCallback(async () => {
    if (!examSubjectId) {
      setSheet(null);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const payload = await api.get('/marks/sheet', { exam_subject_id: examSubjectId });
      setSheet(payload);
      const next = {};
      for (const student of payload.students || []) {
        next[student.id] = {
          marks_obtained: student.marks_obtained ?? '',
          remarks: student.remarks ?? '',
        };
      }
      setEntries(next);
    } catch (failure) {
      setError(failure.message);
      setSheet(null);
    } finally {
      setLoading(false);
    }
  }, [examSubjectId]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    if (!sheet) return;
    setSaving(true);
    setError('');
    try {
      const records = Object.entries(entries)
        .filter(([, entry]) => entry.marks_obtained !== '' && entry.marks_obtained !== null)
        .map(([studentId, entry]) => ({
          student_id: studentId,
          marks_obtained: Number(entry.marks_obtained),
          remarks: entry.remarks || null,
        }));
      await api.post('/marks/bulk', { exam_subject_id: examSubjectId, records });
      notify(t('marks.saved'));
      await load();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  };

  const detail = sheet?.exam_subject || {};
  const maxMarks = Number(detail.max_marks) || 100;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t('nav.marks')}</h1>
          <div className="muted">
            {detail.subject_name || detail.subject || t('marks.subject')} · {t('marks.max')} {maxMarks}
          </div>
        </div>
        <div className="row wrap">
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="marks-exam">{t('marks.exam')}</label>
            <select id="marks-exam" value={examId} onChange={(event) => setExamId(event.target.value)}>
              <option value="">—</option>
              {exams.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="marks-class">{t('attendance.class')}</label>
            <select id="marks-class" value={classId} onChange={(event) => setClassId(event.target.value)}>
              <option value="">—</option>
              {classes.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="marks-subject">{t('marks.subject')}</label>
            <select id="marks-subject" value={examSubjectId} onChange={(event) => setExamSubjectId(event.target.value)}>
              <option value="">—</option>
              {options.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.subject_id__label || row.subject_name || row.id} ({row.max_marks ?? '—'})
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="btn btn-primary" onClick={save} disabled={!sheet || saving}>
            <Icon name="check" size={15} /> {saving ? t('action.saving') : t('marks.save')}
          </button>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      <Card title={t('marks.obtained')} subtitle={sheet ? `${number((sheet.students || []).length)} ${t('nav.students').toLowerCase()}` : undefined}>
        {loading ? (
          <Loading label={t('common.loading')} />
        ) : !sheet || !sheet.students?.length ? (
          <Empty text="Choose an exam, class and subject with enrolled students" />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('attendance.student')}</th>
                  <th>{t('marks.max')}</th>
                  <th>{t('marks.obtained')}</th>
                  <th>{t('marks.grade')}</th>
                  <th>{t('marks.remarks')}</th>
                </tr>
              </thead>
              <tbody>
                {sheet.students.map((student) => {
                  const entry = entries[student.id] || { marks_obtained: '', remarks: '' };
                  return (
                    <tr key={student.id}>
                      <td className="cell-strong">
                        {student.name}
                        <div className="muted small">{student.admission_no}</div>
                      </td>
                      <td>{maxMarks}</td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          max={maxMarks}
                          step="0.5"
                          value={entry.marks_obtained}
                          onChange={(event) =>
                            setEntries((current) => ({
                              ...current,
                              [student.id]: { ...entry, marks_obtained: event.target.value },
                            }))
                          }
                          style={{ maxWidth: 110 }}
                        />
                      </td>
                      <td>
                        {student.grade ? <Badge tone="secondary">{student.grade}</Badge> : <span className="muted">—</span>}
                      </td>
                      <td>
                        <input
                          type="text"
                          value={entry.remarks}
                          onChange={(event) =>
                            setEntries((current) => ({ ...current, [student.id]: { ...entry, remarks: event.target.value } }))
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
