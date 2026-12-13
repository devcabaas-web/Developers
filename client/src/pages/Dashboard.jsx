import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useSession } from '../App.jsx';
import { money, number, percent, dateOnly, dateTime, rateOf, titleize, statusTone } from '../format.js';
import { Card, StatCard, Bars, Badge, Loading, Empty, Alert, Progress } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function Dashboard() {
  const { session, t, can } = useSession();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    api
      .get('/dashboard')
      .then((payload) => {
        if (alive) setData(payload);
      })
      .catch((failure) => {
        if (alive) setError(failure.message);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (error) return <Alert>{error}</Alert>;
  if (!data) return <Loading label={t('app.loading')} />;

  const currency = data.school?.currency || session.school?.currency || 'USD';
  const roleKey = data.role_key || session.user?.role_key || '';
  const isPortal = session.portal || ['parent', 'student'].includes(roleKey);
  const isTeacher = ['teacher', 'class_teacher', 'subject_teacher'].includes(roleKey);

  if (data.platform) {
    return (
      <div className="stack">
        <div className="page-head">
          <div>
            <h1>{t('dash.overview')}</h1>
            <div className="muted">
              {t('dash.greeting')}, {session.user?.full_name} · {titleize(session.user?.role_name || 'platform')}
            </div>
          </div>
          <Link className="btn btn-primary" to="/schools">
            <Icon name="schools" size={16} /> {t('nav.schools')}
          </Link>
        </div>
        <div className="grid cols-4">
          {data.cards.map((card) => (
            <StatCard
              key={card.key}
              label={card.label}
              value={card.format === 'money' ? money(card.value, 'USD') : number(card.value)}
              icon={card.key === 'revenue' ? 'finance' : card.key === 'students' ? 'students' : card.key === 'users' ? 'users' : 'schools'}
            />
          ))}
        </div>
        <div className="grid cols-2">
          <Card title={t('dash.schools')}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('common.name')}</th>
                    <th>Code</th>
                    <th>{t('common.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.schools.map((school) => (
                    <tr key={school.id}>
                      <td className="cell-strong">{school.name}</td>
                      <td>{school.code || '—'}</td>
                      <td>
                        <Badge tone={statusTone(school.status)}>{titleize(school.status)}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Card title="Recent activity">
            <ActivityList rows={data.recent_activity || []} />
          </Card>
        </div>
      </div>
    );
  }

  const totals = data.totals || {};
  const attendanceRate = rateOf(data.attendance_today);
  const daily = (data.daily_attendance || []).slice(-14);

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>
            {t('dash.greeting')}, {session.user?.full_name?.split(' ')[0]}
          </h1>
          <div className="muted">
            {data.school?.name} · {titleize(session.user?.role_name || roleKey)} · {dateOnly(new Date().toISOString())}
          </div>
        </div>
        <div className="row wrap">
          {can('students', 'create') && (
            <Link className="btn btn-primary" to="/r/students?new=1">
              <Icon name="students" size={16} /> {t('action.new')} {t('nav.students')}
            </Link>
          )}
          {can('attendance', 'create') && (
            <Link className="btn btn-ghost" to="/attendance">
              <Icon name="check" size={16} /> {t('nav.attendance')}
            </Link>
          )}
        </div>
      </div>

      {isPortal ? (
        <PortalDashboard data={data} currency={currency} t={t} />
      ) : (
        <>
          <div className="grid cols-4">
            <StatCard label={t('nav.students')} value={number(totals.students)} icon="students" foot={`${number(totals.classes)} ${t('nav.academics').toLowerCase()}`} />
            <StatCard label={t('nav.staff')} value={number(totals.staff)} icon="staff" tone="secondary" foot={`${number(totals.vehicles)} vehicles`} />
            <StatCard
              label={t('dash.revenue')}
              value={money(totals.revenue, currency)}
              icon="finance"
              tone="success"
              foot={`${money(totals.month_revenue, currency)} this month`}
            />
            <StatCard
              label={t('dash.outstanding')}
              value={money(totals.outstanding, currency)}
              icon="wallet"
              tone="warning"
              foot={`${money(totals.expenses, currency)} expenses`}
            />
          </div>

          <div className="grid cols-3">
            <StatCard label="Attendance today" value={percent(attendanceRate)} icon="check" tone="primary" foot={`${number(data.attendance_today?.present)} present · ${number(data.attendance_today?.absent)} absent`} />
            <StatCard label={t('dash.performance')} value={percent(totals.avg_percent)} icon="analytics" tone="secondary" foot="Average across all recorded marks" />
            <StatCard label="Library" value={number(totals.books)} icon="library" tone="accent" foot={`${number((data.library_due || []).length)} loans due`} />
          </div>

          <div className="grid cols-2">
            <Card title="Attendance trend" subtitle="Last 14 recorded school days">
              {daily.length ? (
                <Bars
                  items={daily.map((row) => ({
                    label: String(row.date).slice(5),
                    value: Number(row.present) + Number(row.absent),
                  }))}
                  format={(value) => number(value)}
                />
              ) : (
                <Empty text="No attendance recorded yet" />
              )}
            </Card>
            <Card title={t('dash.revenue')} subtitle="Monthly fee collection">
              {(data.collection || []).length ? (
                <Bars items={(data.collection || []).map((row) => ({ label: row.month, value: Number(row.amount) }))} format={(value) => money(value, currency)} />
              ) : (
                <Empty text="No payments recorded yet" />
              )}
            </Card>
          </div>

          <div className="grid cols-3">
            <Card title="Grade distribution">
              {(data.grade_distribution || []).length ? (
                <div className="chip-list">
                  {data.grade_distribution.map((row) => (
                    <span className="badge muted" key={row.grade}>
                      {row.grade} · {number(row.count)}
                    </span>
                  ))}
                </div>
              ) : (
                <Empty text="No marks recorded yet" />
              )}
            </Card>
            <Card title="Top students">
              {(data.top_students || []).length ? (
                <div className="list">
                  {data.top_students.map((student) => (
                    <div className="list-item" key={student.admission_no || student.name}>
                      <div className="grow">
                        <strong>{student.name}</strong>
                        <div className="muted small">{student.admission_no}</div>
                        <Progress value={Number(student.percent) || 0} />
                      </div>
                      <span className="badge success">{percent(student.percent)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty text="No exam results yet" />
              )}
            </Card>
            <Card title={t('dash.announcements')}>
              {(data.announcements || []).length ? (
                <div className="list">
                  {data.announcements.map((item) => (
                    <div className="list-item" key={item.id}>
                      <div className="grow">
                        <strong>{item.title}</strong>
                        <div className="muted small">{dateOnly(item.published_at)}</div>
                      </div>
                      <Badge tone={statusTone(item.priority)}>{titleize(item.priority || 'info')}</Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty text="No announcements" />
              )}
            </Card>
          </div>

          <div className="grid cols-3">
            <Card title="Upcoming exams">
              {(data.upcoming_exams || []).length ? (
                <div className="list">
                  {data.upcoming_exams.map((exam) => (
                    <div className="list-item" key={exam.id}>
                      <div className="grow">
                        <strong>{exam.name}</strong>
                        <div className="muted small">
                          {titleize(exam.type)} · {dateOnly(exam.start_date)}
                        </div>
                      </div>
                      <Badge tone={statusTone(exam.status)}>{titleize(exam.status)}</Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty text="No scheduled exams" />
              )}
            </Card>
            <Card title="Fee balances">
              {(data.outstanding_students || []).length ? (
                <div className="list">
                  {data.outstanding_students.map((student) => (
                    <div className="list-item" key={student.id}>
                      <div className="grow">
                        <strong>{student.name}</strong>
                        <div className="muted small">{student.admission_no}</div>
                      </div>
                      <span className="badge warning">{money(student.balance, currency)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty text="No outstanding balances" />
              )}
            </Card>
            <Card title="Operations">
              <div className="list">
                <div className="list-item">
                  <span>{t('nav.staff')} leave pending</span>
                  <Badge tone={data.pending_leave ? 'warning' : 'success'}>{number(data.pending_leave)}</Badge>
                </div>
                <div className="list-item">
                  <span>Library loans due</span>
                  <Badge tone={(data.library_due || []).length ? 'warning' : 'success'}>{number((data.library_due || []).length)}</Badge>
                </div>
                {(data.library_due || []).slice(0, 3).map((loan) => (
                  <div className="list-item" key={loan.id}>
                    <div className="grow">
                      <strong>{loan.title}</strong>
                      <div className="muted small">{loan.student_name || '—'}</div>
                    </div>
                    <span className="muted small">{dateOnly(loan.due_date)}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {isTeacher && (
            <div className="grid cols-3">
              <Card title="My classes">
                {(data.my_classes || []).length ? (
                  <div className="chip-list">
                    {data.my_classes.map((row) => (
                      <span className="badge secondary" key={row.id}>
                        {row.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <Empty text="No classes assigned" />
                )}
              </Card>
              <Card title="My subjects">
                {(data.my_subjects || []).length ? (
                  <div className="chip-list">
                    {data.my_subjects.map((row) => (
                      <span className="badge muted" key={row.id}>
                        {row.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <Empty text="No subjects assigned" />
                )}
              </Card>
              <Card title={t('dash.timetable')}>
                {(data.my_timetable || []).length ? (
                  <div className="list">
                    {data.my_timetable.slice(0, 6).map((slot) => (
                      <div className="list-item" key={slot.id}>
                        <div className="grow">
                          <strong>{slot.subject_name || slot.class_name}</strong>
                          <div className="muted small">{slot.class_name}</div>
                        </div>
                        <span className="muted small">
                          {DAYS[Number(slot.day_of_week) % 7]} {String(slot.start_time || '').slice(0, 5)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <Empty text="No timetable slots" />
                )}
              </Card>
            </div>
          )}

          <Card title="Recent activity">
            <ActivityList rows={data.recent_activity || []} />
          </Card>
        </>
      )}
    </div>
  );
}

function PortalDashboard({ data, currency, t }) {
  const children = data.children || [];
  return (
    <>
      <div className="grid cols-2">
        {children.map((child) => (
          <Card key={child.id} title={child.name} subtitle={`${child.admission_no} · ${child.class_name || '—'}`}>
            <div className="kpi-inline">
              <div>
                <div className="muted small">{t('dash.performance')}</div>
                <div className="big">{percent(child.average)}</div>
              </div>
              <div>
                <div className="muted small">Attendance</div>
                <div className="big">{percent(child.attendance_rate)}</div>
              </div>
              <div>
                <div className="muted small">{t('dash.fees')}</div>
                <div className="big">{money(child.fee_balance, currency)}</div>
              </div>
            </div>
            <Progress value={Number(child.average) || 0} />
          </Card>
        ))}
        {!children.length && (
          <Card title={t('dash.children')}>
            <Empty text="No student linked to this account yet" />
          </Card>
        )}
      </div>

      <div className="grid cols-2">
        <Card title={t('dash.results')}>
          {(data.results || []).length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('marks.subject')}</th>
                    <th>{t('marks.obtained')}</th>
                    <th>{t('marks.grade')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.results || []).slice(0, 12).map((row) => (
                    <tr key={row.id}>
                      <td>{row.subject}</td>
                      <td>
                        {row.marks_obtained}/{row.max_marks}
                      </td>
                      <td>
                        <Badge tone={statusTone(row.grade)}>{row.grade || '—'}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty text="No results published yet" />
          )}
        </Card>
        <Card title={t('dash.timetable')}>
          {(data.timetable || []).length ? (
            <div className="list">
              {data.timetable.slice(0, 8).map((slot) => (
                <div className="list-item" key={slot.id}>
                  <div className="grow">
                    <strong>{slot.subject_name || slot.class_name}</strong>
                    <div className="muted small">{slot.teacher_name || slot.class_name}</div>
                  </div>
                  <span className="muted small">
                    {DAYS[Number(slot.day_of_week) % 7]} {String(slot.start_time || '').slice(0, 5)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <Empty text="No timetable published yet" />
          )}
        </Card>
      </div>

      <div className="grid cols-2">
        <Card title={t('dash.fees')}>
          {(data.fee_items || []).length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('common.amount')}</th>
                    <th>Paid</th>
                    <th>Balance</th>
                    <th>{t('common.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.fee_items.map((item) => (
                    <tr key={item.id}>
                      <td>{money(item.amount, currency)}</td>
                      <td>{money(item.paid_amount, currency)}</td>
                      <td>{money(item.balance, currency)}</td>
                      <td>
                        <Badge tone={statusTone(item.status)}>{titleize(item.status)}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty text="No fee assignments" />
          )}
        </Card>
        <Card title={t('dash.announcements')}>
          {(data.announcements || []).length ? (
            <div className="list">
              {data.announcements.map((item) => (
                <div className="list-item" key={item.id}>
                  <div className="grow">
                    <strong>{item.title}</strong>
                    <div className="muted small">{dateOnly(item.published_at)}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty text="No announcements" />
          )}
        </Card>
      </div>
    </>
  );
}

function ActivityList({ rows }) {
  if (!rows.length) return <Empty text="No recorded activity" />;
  return (
    <div className="list">
      {rows.map((row, index) => (
        <div className="list-item" key={`${row.created_at}-${index}`}>
          <div className="grow">
            <strong>{titleize(row.action)}</strong>
            <div className="muted small">
              {row.actor_name || 'System'} · {titleize(row.module || row.entity || '')}
            </div>
          </div>
          <span className="muted small">{dateTime(row.created_at)}</span>
        </div>
      ))}
    </div>
  );
}
