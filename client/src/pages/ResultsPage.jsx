import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useSession } from '../App.jsx';
import { number, percent, dateOnly } from '../format.js';
import { Card, Loading, Empty, Alert, Badge, Modal, StatCard } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function printReport(report) {
  const win = window.open('', '_blank');
  if (!win) return;
  const rows = (report.marks || [])
    .map(
      (mark) => `<tr><td>${esc(mark.subject)}</td><td>${esc(mark.max_marks)}</td><td>${esc(mark.marks_obtained)}</td><td>${esc(mark.grade ?? '—')}</td><td>${esc(mark.remarks ?? '')}</td></tr>`,
    )
    .join('');
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Report card — ${esc(report.student?.name)}</title>
  <style>
    body{font-family:Inter,Arial,sans-serif;padding:32px;color:#111827}
    h1{margin:0;font-size:22px} .muted{color:#6b7280;font-size:13px}
    header{display:flex;justify-content:space-between;border-bottom:2px solid #111827;padding-bottom:12px;margin-bottom:18px}
    table{width:100%;border-collapse:collapse;margin-top:12px}
    th,td{border-bottom:1px solid #e5e7eb;padding:8px;text-align:left;font-size:13px}
    th{background:#f3f4f6} .summary{display:flex;gap:24px;margin-top:18px;font-size:13px}
    .summary b{display:block;font-size:18px}
  </style></head><body>
  <header><div><h1>${esc(report.school?.name ?? 'School')}</h1>
  <div class="muted">${esc(report.school?.address ?? '')} ${esc(report.school?.phone ?? '')}</div></div>
  <div class="muted" style="text-align:right">${esc(report.exam?.name ?? '')}<br>Generated ${esc(dateOnly(report.generated_at))}</div></header>
  <div><strong>${esc(report.student?.name)}</strong> · ${esc(report.student?.admission_no ?? '')} · ${esc(report.student?.class_name ?? '')}</div>
  <table><thead><tr><th>Subject</th><th>Max</th><th>Obtained</th><th>Grade</th><th>Remarks</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="summary">
    <div>Total<b>${esc(report.summary?.obtained)} / ${esc(report.summary?.max_total)}</b></div>
    <div>Percentage<b>${esc(report.summary?.percent)}%</b></div>
    <div>Grade<b>${esc(report.summary?.grade ?? '—')}</b></div>
    <div>Rank<b>${esc(report.summary?.rank ?? '—')}</b></div>
    <div>Attendance<b>${esc(report.summary?.attendance?.present ?? 0)} present</b></div>
  </div>
  <p class="muted">${esc(report.summary?.remark ?? '')}</p>
  </body></html>`);
  win.document.close();
  win.focus();
  win.print();
}

export default function ResultsPage() {
  const { session, t } = useSession();
  const exams = session.lookups?.exams || [];
  const classes = session.lookups?.classes || [];
  const [examId, setExamId] = useState(exams[0]?.id || '');
  const [classId, setClassId] = useState(classes[0]?.id || '');
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);

  const load = useCallback(async () => {
    if (!examId || !classId) {
      setPayload(null);
      return;
    }
    setLoading(true);
    setError('');
    try {
      setPayload(await api.get('/results', { exam_id: examId, class_id: classId }));
    } catch (failure) {
      setError(failure.message);
      setPayload(null);
    } finally {
      setLoading(false);
    }
  }, [examId, classId]);

  useEffect(() => {
    load();
  }, [load]);

  const openReport = async (studentId) => {
    setReportLoading(true);
    setError('');
    try {
      setReport(await api.get(`/report-card/${studentId}`, { exam_id: examId }));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setReportLoading(false);
    }
  };

  const stats = useMemo(() => {
    if (!payload) return null;
    const rows = payload.rows || [];
    const ranked = rows.filter((row) => row.entered > 0);
    const top = ranked.slice().sort((a, b) => (a.rank || 999) - (b.rank || 999))[0];
    const passed = ranked.filter((row) => Number(row.percent) >= 50).length;
    return {
      average: payload.average ?? 0,
      ranked: ranked.length,
      top,
      passRate: ranked.length ? Math.round((passed * 1000) / ranked.length) / 10 : 0,
    };
  }, [payload]);

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t('nav.results')}</h1>
          <div className="muted">{payload?.exam?.name || t('results.title')}</div>
        </div>
        <div className="row wrap">
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="res-exam">{t('marks.exam')}</label>
            <select id="res-exam" value={examId} onChange={(event) => setExamId(event.target.value)}>
              <option value="">—</option>
              {exams.map((row) => (
                <option key={row.id} value={row.id}>{row.name}</option>
              ))}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="res-class">{t('attendance.class')}</label>
            <select id="res-class" value={classId} onChange={(event) => setClassId(event.target.value)}>
              <option value="">—</option>
              {classes.map((row) => (
                <option key={row.id} value={row.id}>{row.name}</option>
              ))}
            </select>
          </div>
          <button type="button" className="btn btn-ghost" onClick={() => window.print()}>
            <Icon name="print" size={15} /> {t('action.print')}
          </button>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      {stats && (
        <div className="grid cols-4">
          <StatCard label={t('results.average')} value={percent(stats.average)} icon="analytics" tone="primary" />
          <StatCard label={t('results.pass_rate')} value={percent(stats.passRate)} icon="check" tone="success" />
          <StatCard label={t('results.ranked')} value={number(stats.ranked)} icon="students" tone="secondary" />
          <StatCard label={t('results.top')} value={stats.top ? stats.top.name : '—'} icon="star" tone="accent" foot={stats.top ? percent(stats.top.percent) : ''} />
        </div>
      )}

      <Card title={t('results.title')} subtitle={payload?.class?.name}>
        {loading ? (
          <Loading label={t('common.loading')} />
        ) : !payload || !payload.rows?.length ? (
          <Empty text="Choose an exam and class with enrolled students" />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('results.rank')}</th>
                  <th>{t('attendance.student')}</th>
                  {(payload.subjects || []).map((subject) => (
                    <th key={subject.id}>{subject.subject_name}</th>
                  ))}
                  <th>{t('marks.obtained')}</th>
                  <th>%</th>
                  <th>{t('marks.grade')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {payload.rows.map((row) => (
                  <tr key={row.student_id}>
                    <td className="cell-strong">{row.rank ?? '—'}</td>
                    <td>
                      {row.name}
                      <div className="muted small">{row.admission_no}</div>
                    </td>
                    {row.cells.map((cell) => (
                      <td key={cell.exam_subject_id}>
                        {cell.marks_obtained === null ? <span className="muted">—</span> : `${cell.marks_obtained}/${cell.max_marks}`}
                      </td>
                    ))}
                    <td className="cell-strong">{row.obtained} / {row.max_total}</td>
                    <td>{percent(row.percent)}</td>
                    <td>{row.grade ? <Badge tone={Number(row.percent) >= 50 ? 'success' : 'danger'}>{row.grade}</Badge> : <span className="muted">—</span>}</td>
                    <td className="cell-actions">
                      <button type="button" className="icon-button" title={t('results.report_card')} onClick={() => openReport(row.student_id)}>
                        <Icon name="print" size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {reportLoading && <Loading label={t('common.loading')} />}

      {report && (
        <Modal title={t('results.report_card')} onClose={() => setReport(null)} width={820}>
          <div className="report-card">
            <div className="between">
              <div>
                <h3>{report.school?.name}</h3>
                <div className="muted small">{report.school?.address} {report.school?.phone}</div>
              </div>
              <div className="muted small" style={{ textAlign: 'right' }}>
                {report.exam?.name}
                <br />
                {dateOnly(report.generated_at)}
              </div>
            </div>
            <hr />
            <div className="row wrap between">
              <div>
                <strong>{report.student?.name}</strong>
                <div className="muted small">{report.student?.admission_no} · {report.student?.class_name}</div>
              </div>
              <div className="muted small">
                {t('results.rank')}: <strong>{report.summary?.rank ?? '—'}</strong>
              </div>
            </div>
            <table>
              <thead>
                <tr>
                  <th>{t('marks.subject')}</th>
                  <th>{t('marks.max')}</th>
                  <th>{t('marks.obtained')}</th>
                  <th>{t('marks.grade')}</th>
                  <th>{t('marks.remarks')}</th>
                </tr>
              </thead>
              <tbody>
                {(report.marks || []).map((mark, index) => (
                  <tr key={index}>
                    <td>{mark.subject}</td>
                    <td>{mark.max_marks}</td>
                    <td>{mark.marks_obtained}</td>
                    <td>{mark.grade ?? '—'}</td>
                    <td>{mark.remarks ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="grid cols-4" style={{ marginTop: 16 }}>
              <div><div className="muted small">Total</div><strong>{report.summary?.obtained} / {report.summary?.max_total}</strong></div>
              <div><div className="muted small">%</div><strong>{report.summary?.percent}%</strong></div>
              <div><div className="muted small">{t('marks.grade')}</div><strong>{report.summary?.grade ?? '—'}</strong></div>
              <div><div className="muted small">Attendance</div><strong>{report.summary?.attendance?.present ?? 0} present</strong></div>
            </div>
            {report.summary?.remark && <p className="muted small">{report.summary.remark}</p>}
          </div>
          <div className="row" style={{ marginTop: 16 }}>
            <button type="button" className="btn btn-primary" onClick={() => printReport(report)}>
              <Icon name="print" size={15} /> {t('action.print')}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setReport(null)}>
              {t('action.close')}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
