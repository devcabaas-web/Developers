import express from 'express';
import { all, get, run, tx, uuid, nowIso } from '../db.js';
import { RESOURCES } from '../resources.js';
import { MODULES, ACTIONS, PERMISSION_CATALOG, hasPermission, PORTAL_ROLES } from '../permissions.js';
import { requirePermission, portalStudentIds, audit, notify } from '../security.js';
import { ApiError, badRequest, forbidden, notFound, isoDate } from '../util.js';
import { FONTS, PRESETS, DEFAULT_THEME, presetTheme, sanitizeTheme } from '../theme.js';
import { saveTheme, themeForSchool } from './auth.js';
import { gradeForPercent, defaultGradeScaleId } from '../business.js';

const router = express.Router();
const isPortal = (user) => PORTAL_ROLES.includes(user.role_key);
const round = (n, d = 2) => Math.round((Number(n) || 0) * 10 ** d) / 10 ** d;

/* ------------------------------------------------------------------ */
/* Bootstrap + metadata                                                */
/* ------------------------------------------------------------------ */

router.get('/bootstrap', (req, res) => {
  const { user, schoolId } = req;
  const canViewRoles = hasPermission(user.permissions, 'roles', 'view');
  const roles = canViewRoles
    ? all(
        `SELECT id, school_id, key, name, category, description, permissions, is_system
         FROM roles WHERE school_id IS NULL OR school_id = ? ORDER BY category, name`,
        [schoolId ?? '__platform__'],
      ).map((r) => ({ ...r, permissions: JSON.parse(r.permissions) }))
    : [];
  const schools = user.is_platform
    ? all('SELECT id, name, code, status, currency FROM schools ORDER BY name')
    : [];
  res.json({
    user,
    school: schoolId ? get('SELECT * FROM schools WHERE id = ?', [schoolId]) : null,
    theme: themeForSchool(schoolId),
    permissions: user.permissions,
    is_platform: user.is_platform,
    portal: isPortal(user),
    modules: MODULES,
    actions: ACTIONS,
    permission_catalog: PERMISSION_CATALOG,
    resources: RESOURCES,
    fonts: FONTS,
    presets: PRESETS,
    default_theme: DEFAULT_THEME,
    roles,
    schools,
    lookups: lookupData(schoolId, user),
    unread_notifications: user.id
      ? Number(get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL', [user.id])?.c ?? 0)
      : 0,
  });
});

export function lookupData(schoolId, user) {
  if (!schoolId) return {};
  const scope = isPortal(user) ? portalStudentIds(user) : null;
  const students = scope
    ? scope.length
      ? all(
          `SELECT id, admission_no, first_name, last_name, class_id FROM students
           WHERE school_id = ? AND id IN (${scope.map(() => '?').join(',')}) ORDER BY first_name`,
          [schoolId, ...scope],
        )
      : []
    : all(
        `SELECT id, admission_no, first_name, last_name, class_id FROM students
         WHERE school_id = ? AND status <> 'archived' ORDER BY first_name LIMIT 3000`,
        [schoolId],
      );
  return {
    classes: all('SELECT id, name, level, class_teacher_id FROM classes WHERE school_id = ? ORDER BY COALESCE(level, 999), name', [schoolId]),
    sections: all('SELECT id, class_id, name FROM sections WHERE school_id = ? ORDER BY name', [schoolId]),
    subjects: all('SELECT id, code, name FROM subjects WHERE school_id = ? ORDER BY name', [schoolId]),
    terms: all('SELECT id, name, academic_year_id, is_current FROM terms WHERE school_id = ? ORDER BY start_date DESC', [schoolId]),
    academic_years: all('SELECT id, name, is_current FROM academic_years WHERE school_id = ? ORDER BY start_date DESC', [schoolId]),
    staff: all('SELECT id, staff_no, first_name, last_name, role_title, department FROM staff WHERE school_id = ? ORDER BY first_name', [schoolId]),
    students,
    guardians: all('SELECT id, full_name, phone, relation FROM guardians WHERE school_id = ? ORDER BY full_name', [schoolId]),
    fee_structures: all('SELECT id, name, class_id, term_id FROM fee_structures WHERE school_id = ? ORDER BY name', [schoolId]),
    exams: all('SELECT id, name, term_id, status FROM exams WHERE school_id = ? ORDER BY COALESCE(start_date, created_at) DESC', [schoolId]),
    exam_subjects: all(
      `SELECT es.id, es.exam_id, es.class_id, es.subject_id, es.max_marks,
              e.name AS exam_name, c.name AS class_name, s.name AS subject_name
       FROM exam_subjects es
       JOIN exams e ON e.id = es.exam_id
       JOIN classes c ON c.id = es.class_id
       JOIN subjects s ON s.id = es.subject_id
       WHERE es.school_id = ? ORDER BY e.name, c.name, s.name`,
      [schoolId],
    ),
    routes: all('SELECT id, name, fee_amount FROM routes WHERE school_id = ? ORDER BY name', [schoolId]),
    vehicles: all('SELECT id, plate_no, model FROM vehicles WHERE school_id = ? ORDER BY plate_no', [schoolId]),
    drivers: all('SELECT id, full_name, phone FROM drivers WHERE school_id = ? ORDER BY full_name', [schoolId]),
    book_categories: all('SELECT id, name FROM book_categories WHERE school_id = ? ORDER BY name', [schoolId]),
    grade_scales: all('SELECT id, name, is_default FROM grade_scales WHERE school_id = ? ORDER BY name', [schoolId]),
    users: all('SELECT id, full_name, email FROM users WHERE school_id = ? ORDER BY full_name', [schoolId]),
    roles: all('SELECT id, key, name FROM roles WHERE school_id IS NULL OR school_id = ? ORDER BY name', [schoolId]),
  };
}

router.get('/lookups', (req, res) => {
  res.json(lookupData(req.schoolId, req.user));
});

/* ------------------------------------------------------------------ */
/* Dashboard                                                           */
/* ------------------------------------------------------------------ */

function attendanceSummary(schoolId, from, to, classId) {
  const params = [schoolId, from, to];
  let sql = `SELECT status, COUNT(*) AS c FROM student_attendance
             WHERE school_id = ? AND date BETWEEN ? AND ?`;
  if (classId) {
    sql += ' AND class_id = ?';
    params.push(classId);
  }
  sql += ' GROUP BY status';
  const rows = all(sql, params);
  const summary = { present: 0, absent: 0, late: 0, excused: 0, total: 0 };
  for (const row of rows) {
    summary[row.status] = Number(row.c);
    summary.total += Number(row.c);
  }
  summary.rate = summary.total ? round(((summary.present + summary.late) / summary.total) * 100, 1) : 0;
  return summary;
}

router.get('/dashboard', (req, res) => {
  const { schoolId, user } = req;
  if (!schoolId) {
    const schools = all('SELECT id, name, code, status FROM schools ORDER BY name');
    return res.json({
      platform: true,
      cards: [
        { key: 'schools', label: 'Schools', value: schools.length },
        { key: 'users', label: 'Users', value: Number(get('SELECT COUNT(*) AS c FROM users')?.c ?? 0) },
        { key: 'students', label: 'Students', value: Number(get('SELECT COUNT(*) AS c FROM students')?.c ?? 0) },
        { key: 'revenue', label: 'Fees collected', value: Number(get('SELECT COALESCE(SUM(amount),0) AS s FROM payments')?.s ?? 0), format: 'money' },
      ],
      schools,
      recent_activity: all(
        `SELECT a.action, a.module, a.actor_name, a.created_at, a.details FROM audit_logs a
         ORDER BY a.created_at DESC LIMIT 12`,
      ),
    });
  }

  const today = isoDate();
  const monthStart = `${today.slice(0, 7)}-01`;
  const totals = {
    students: Number(get("SELECT COUNT(*) AS c FROM students WHERE school_id = ? AND status = 'active'", [schoolId])?.c ?? 0),
    staff: Number(get("SELECT COUNT(*) AS c FROM staff WHERE school_id = ? AND status = 'active'", [schoolId])?.c ?? 0),
    classes: Number(get('SELECT COUNT(*) AS c FROM classes WHERE school_id = ?', [schoolId])?.c ?? 0),
    sections: Number(get('SELECT COUNT(*) AS c FROM sections WHERE school_id = ?', [schoolId])?.c ?? 0),
    revenue: Number(get('SELECT COALESCE(SUM(amount),0) AS s FROM payments WHERE school_id = ?', [schoolId])?.s ?? 0),
    month_revenue: Number(
      get('SELECT COALESCE(SUM(amount),0) AS s FROM payments WHERE school_id = ? AND paid_at >= ?', [schoolId, monthStart])?.s ?? 0,
    ),
    outstanding: Number(get('SELECT COALESCE(SUM(balance),0) AS s FROM student_fees WHERE school_id = ?', [schoolId])?.s ?? 0),
    expenses: Number(get('SELECT COALESCE(SUM(amount),0) AS s FROM expenses WHERE school_id = ?', [schoolId])?.s ?? 0),
    avg_percent: Number(
      get(
        `SELECT AVG(CASE WHEN es.max_marks > 0 THEN m.marks_obtained * 100.0 / es.max_marks ELSE NULL END) AS v
         FROM marks m JOIN exam_subjects es ON es.id = m.exam_subject_id WHERE m.school_id = ?`,
        [schoolId],
      )?.v ?? 0,
    ),
    books: Number(get('SELECT COALESCE(SUM(copies_available),0) AS s FROM books WHERE school_id = ?', [schoolId])?.s ?? 0),
    vehicles: Number(get("SELECT COUNT(*) AS c FROM vehicles WHERE school_id = ? AND status = 'active'", [schoolId])?.c ?? 0),
  };
  const attendance = attendanceSummary(schoolId, monthStart, today);
  const attendance_today = attendanceSummary(schoolId, today, today);

  const daily = all(
    `SELECT date, SUM(CASE WHEN status IN ('present','late') THEN 1 ELSE 0 END) AS present,
            SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent
     FROM student_attendance WHERE school_id = ? AND date >= ?
     GROUP BY date ORDER BY date`,
    [schoolId, isoDate(new Date(Date.now() - 13 * 86400000))],
  );

  const collection = all(
    `SELECT substr(paid_at, 1, 7) AS month, COALESCE(SUM(amount),0) AS amount
     FROM payments WHERE school_id = ? AND paid_at >= ?
     GROUP BY month ORDER BY month`,
    [schoolId, `${new Date(Date.now() - 150 * 86400000).toISOString().slice(0, 7)}-01`],
  );

  const grades = all(
    `SELECT m.grade AS grade, COUNT(*) AS c FROM marks m
     WHERE m.school_id = ? AND m.grade IS NOT NULL GROUP BY m.grade ORDER BY m.grade`,
    [schoolId],
  );

  const top_students = all(
    `SELECT s.id, s.first_name || ' ' || s.last_name AS name, s.admission_no,
            ROUND(AVG(m.marks_obtained * 100.0 / NULLIF(es.max_marks, 0)), 1) AS percent
     FROM marks m
     JOIN students s ON s.id = m.student_id
     JOIN exam_subjects es ON es.id = m.exam_subject_id
     WHERE m.school_id = ? GROUP BY s.id ORDER BY percent DESC LIMIT 5`,
    [schoolId],
  );

  const recent_activity = all(
    `SELECT action, module, actor_name, entity, details, created_at FROM audit_logs
     WHERE school_id = ? ORDER BY created_at DESC LIMIT 10`,
    [schoolId],
  );

  const response = {
    platform: false,
    school: get('SELECT * FROM schools WHERE id = ?', [schoolId]),
    role_key: user.role_key,
    totals,
    attendance,
    attendance_today,
    daily_attendance: daily,
    collection,
    grade_distribution: grades.map((g) => ({ grade: g.grade, count: Number(g.c) })),
    top_students,
    recent_activity,
    upcoming_exams: all(
      `SELECT id, name, type, start_date, status FROM exams
       WHERE school_id = ? AND (start_date IS NULL OR start_date >= ?) ORDER BY COALESCE(start_date, '9999') LIMIT 5`,
      [schoolId, today],
    ),
    announcements: all(
      `SELECT id, title, body, priority, audience, published_at FROM announcements
       WHERE school_id = ? ORDER BY COALESCE(published_at, created_at) DESC LIMIT 5`,
      [schoolId],
    ),
    outstanding_students: all(
      `SELECT s.id, s.first_name || ' ' || s.last_name AS name, s.admission_no, f.balance
       FROM student_fees f JOIN students s ON s.id = f.student_id
       WHERE f.school_id = ? AND f.balance > 0 ORDER BY f.balance DESC LIMIT 6`,
      [schoolId],
    ),
    pending_leave: Number(
      get("SELECT COUNT(*) AS c FROM leave_requests WHERE school_id = ? AND status = 'pending'", [schoolId])?.c ?? 0,
    ),
    library_due: all(
      `SELECT l.id, b.title, l.due_date, s.first_name || ' ' || s.last_name AS student_name
       FROM book_loans l JOIN books b ON b.id = l.book_id
       LEFT JOIN students s ON s.id = l.student_id
       WHERE l.school_id = ? AND l.status = 'issued' AND l.due_date <= ? ORDER BY l.due_date LIMIT 6`,
      [schoolId, today],
    ),
  };

  if (user.role_key === 'teacher' || user.role_key === 'class_teacher' || user.role_key === 'subject_teacher') {
    response.my_classes = all(
      `SELECT DISTINCT c.id, c.name FROM classes c
       LEFT JOIN class_subjects cs ON cs.class_id = c.id
       WHERE c.school_id = ? AND (c.class_teacher_id = ? OR cs.teacher_id = ?) ORDER BY c.name`,
      [schoolId, user.staff_id, user.staff_id],
    );
    response.my_subjects = all(
      `SELECT DISTINCT s.id, s.name, s.code FROM class_subjects cs
       JOIN subjects s ON s.id = cs.subject_id
       WHERE cs.school_id = ? AND cs.teacher_id = ? ORDER BY s.name`,
      [schoolId, user.staff_id],
    );
    response.my_timetable = all(
      `SELECT t.*, c.name AS class_name, s.name AS subject_name
       FROM timetable_slots t JOIN classes c ON c.id = t.class_id
       LEFT JOIN subjects s ON s.id = t.subject_id
       WHERE t.school_id = ? AND t.teacher_id = ? ORDER BY t.day_of_week, t.start_time`,
      [schoolId, user.staff_id],
    );
  }

  if (user.role_key === 'parent' || user.role_key === 'student') {
    const ids = portalStudentIds(user);
    if (ids.length) {
      const placeholders = ids.map(() => '?').join(',');
      response.children = all(
        `SELECT s.id, s.admission_no, s.first_name || ' ' || s.last_name AS name, s.class_id, c.name AS class_name,
                (SELECT ROUND(AVG(CASE WHEN es.max_marks > 0 THEN m.marks_obtained * 100.0 / es.max_marks END), 1)
                 FROM marks m JOIN exam_subjects es ON es.id = m.exam_subject_id WHERE m.student_id = s.id) AS average,
                (SELECT COALESCE(SUM(balance),0) FROM student_fees f WHERE f.student_id = s.id) AS fee_balance,
                (SELECT ROUND(SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*),0), 1)
                 FROM student_attendance a WHERE a.student_id = s.id) AS attendance_rate
         FROM students s LEFT JOIN classes c ON c.id = s.class_id
         WHERE s.school_id = ? AND s.id IN (${placeholders})`,
        [schoolId, ...ids],
      );
      response.timetable = all(
        `SELECT t.*, c.name AS class_name, s.name AS subject_name, s2.first_name || ' ' || s2.last_name AS teacher_name
         FROM timetable_slots t JOIN classes c ON c.id = t.class_id
         LEFT JOIN subjects s ON s.id = t.subject_id
         LEFT JOIN staff s2 ON s2.id = t.teacher_id
         WHERE t.school_id = ? AND t.class_id IN (SELECT class_id FROM students WHERE id IN (${placeholders}))
         ORDER BY t.day_of_week, t.start_time`,
        [schoolId, ...ids],
      );
      response.results = all(
        `SELECT m.id, s.first_name || ' ' || s.last_name AS student_name, sub.name AS subject, e.name AS exam,
                m.marks_obtained, es.max_marks, m.grade, ROUND(m.marks_obtained * 100.0 / NULLIF(es.max_marks,0), 1) AS percent
         FROM marks m JOIN students s ON s.id = m.student_id
         JOIN exam_subjects es ON es.id = m.exam_subject_id
         JOIN exams e ON e.id = es.exam_id JOIN subjects sub ON sub.id = es.subject_id
         WHERE m.school_id = ? AND m.student_id IN (${placeholders})
         ORDER BY e.name DESC, sub.name LIMIT 60`,
        [schoolId, ...ids],
      );
      response.fee_items = all(
        `SELECT f.id, s.first_name || ' ' || s.last_name AS student_name, f.total_amount, f.amount_paid, f.balance, f.status, f.due_date
         FROM student_fees f JOIN students s ON s.id = f.student_id
         WHERE f.school_id = ? AND f.student_id IN (${placeholders}) ORDER BY f.due_date`,
        [schoolId, ...ids],
      );
      response.attendance_recent = all(
        `SELECT a.date, a.status, s.first_name || ' ' || s.last_name AS student_name
         FROM student_attendance a JOIN students s ON s.id = a.student_id
         WHERE a.school_id = ? AND a.student_id IN (${placeholders})
         ORDER BY a.date DESC LIMIT 30`,
        [schoolId, ...ids],
      );
    }
    response.notifications = all(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 10',
      [user.id],
    );
  }

  res.json(response);
});

/* ------------------------------------------------------------------ */
/* Analytics                                                           */
/* ------------------------------------------------------------------ */

router.get('/analytics', (req, res) => {
  const { schoolId } = req;
  const from = String(req.query.from ?? isoDate(new Date(Date.now() - 180 * 86400000)));
  const to = String(req.query.to ?? isoDate());
  const revenue = all(
    `SELECT substr(paid_at,1,7) AS month, COALESCE(SUM(amount),0) AS amount FROM payments
     WHERE school_id = ? AND paid_at BETWEEN ? AND ? GROUP BY month ORDER BY month`,
    [schoolId, from, to],
  );
  const expenseRows = all(
    `SELECT substr(paid_at,1,7) AS month, COALESCE(SUM(amount),0) AS amount FROM expenses
     WHERE school_id = ? AND paid_at BETWEEN ? AND ? GROUP BY month ORDER BY month`,
    [schoolId, from, to],
  );
  const by_category = all(
    `SELECT category, COALESCE(SUM(amount),0) AS amount FROM expenses
     WHERE school_id = ? AND paid_at BETWEEN ? AND ? GROUP BY category ORDER BY amount DESC`,
    [schoolId, from, to],
  );
  const attendance_daily = all(
    `SELECT date,
            SUM(CASE WHEN status IN ('present','late') THEN 1 ELSE 0 END) AS present,
            SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent,
            SUM(CASE WHEN status = 'late' THEN 1 ELSE 0 END) AS late
     FROM student_attendance WHERE school_id = ? AND date BETWEEN ? AND ?
     GROUP BY date ORDER BY date`,
    [schoolId, from, to],
  );
  const by_class = all(
    `SELECT c.id, c.name,
            COUNT(DISTINCT s.id) AS students,
            (SELECT ROUND(AVG(CASE WHEN es.max_marks > 0 THEN m.marks_obtained * 100.0 / es.max_marks END), 1)
             FROM marks m JOIN exam_subjects es ON es.id = m.exam_subject_id
             JOIN students st ON st.id = m.student_id WHERE st.class_id = c.id) AS average,
            (SELECT ROUND(SUM(CASE WHEN a.status IN ('present','late') THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*),0), 1)
             FROM student_attendance a JOIN students st2 ON st2.id = a.student_id WHERE st2.class_id = c.id) AS attendance
     FROM classes c LEFT JOIN students s ON s.class_id = c.id AND s.status = 'active'
     WHERE c.school_id = ? GROUP BY c.id ORDER BY c.name`,
    [schoolId],
  );
  const grade_distribution = all(
    `SELECT grade, COUNT(*) AS count FROM marks WHERE school_id = ? AND grade IS NOT NULL GROUP BY grade ORDER BY grade`,
    [schoolId],
  );
  const gender = all(
    `SELECT COALESCE(gender,'unspecified') AS gender, COUNT(*) AS count FROM students
     WHERE school_id = ? AND status = 'active' GROUP BY gender`,
    [schoolId],
  );
  const subject_performance = all(
    `SELECT sub.name AS subject, ROUND(AVG(m.marks_obtained * 100.0 / NULLIF(es.max_marks,0)), 1) AS average,
            COUNT(m.id) AS entries
     FROM marks m JOIN exam_subjects es ON es.id = m.exam_subject_id JOIN subjects sub ON sub.id = es.subject_id
     WHERE m.school_id = ? GROUP BY sub.id ORDER BY average DESC`,
    [schoolId],
  );
  const summary = {
    revenue: Number(get('SELECT COALESCE(SUM(amount),0) AS s FROM payments WHERE school_id = ? AND paid_at BETWEEN ? AND ?', [schoolId, from, to])?.s ?? 0),
    expenses: Number(get('SELECT COALESCE(SUM(amount),0) AS s FROM expenses WHERE school_id = ? AND paid_at BETWEEN ? AND ?', [schoolId, from, to])?.s ?? 0),
    outstanding: Number(get('SELECT COALESCE(SUM(balance),0) AS s FROM student_fees WHERE school_id = ?', [schoolId])?.s ?? 0),
    attendance_rate: attendanceSummary(schoolId, from, to).rate,
    average_percent: Number(
      get(
        `SELECT AVG(CASE WHEN es.max_marks > 0 THEN m.marks_obtained * 100.0 / es.max_marks END) AS v
         FROM marks m JOIN exam_subjects es ON es.id = m.exam_subject_id WHERE m.school_id = ?`,
        [schoolId],
      )?.v ?? 0,
    ),
  };
  summary.net = round(summary.revenue - summary.expenses);
  res.json({
    range: { from, to },
    summary,
    revenue,
    expenses: expenseRows,
    expenses_by_category: by_category,
    attendance_daily,
    classes: by_class,
    grade_distribution,
    gender,
    subject_performance,
  });
});

/* ------------------------------------------------------------------ */
/* Global search                                                       */
/* ------------------------------------------------------------------ */

router.get('/search', (req, res) => {
  const q = String(req.query.q ?? '').trim();
  if (q.length < 2) return res.json({ students: [], staff: [], books: [], classes: [], exams: [] });
  const like = `%${q.replace(/[%_]/g, '')}%`;
  const schoolId = req.schoolId;
  const scope = isPortal(req.user) ? portalStudentIds(req.user) : null;
  const studentSql = scope
    ? `SELECT id, admission_no, first_name || ' ' || last_name AS name FROM students
       WHERE school_id = ? AND (first_name LIKE ? OR last_name LIKE ? OR admission_no LIKE ?)
       AND id IN (${scope.map(() => '?').join(',') || "''"}) LIMIT 8`
    : `SELECT id, admission_no, first_name || ' ' || last_name AS name FROM students
       WHERE school_id = ? AND (first_name LIKE ? OR last_name LIKE ? OR admission_no LIKE ?) LIMIT 8`;
  res.json({
    students: all(studentSql, scope ? [schoolId, like, like, like, ...scope] : [schoolId, like, like, like]),
    staff: all(
      `SELECT id, staff_no, first_name || ' ' || last_name AS name FROM staff
       WHERE school_id = ? AND (first_name LIKE ? OR last_name LIKE ? OR staff_no LIKE ?) LIMIT 8`,
      [schoolId, like, like, like],
    ),
    books: all('SELECT id, title, author FROM books WHERE school_id = ? AND (title LIKE ? OR author LIKE ?) LIMIT 8', [
      schoolId,
      like,
      like,
    ]),
    classes: all('SELECT id, name FROM classes WHERE school_id = ? AND name LIKE ? LIMIT 8', [schoolId, like]),
    exams: all('SELECT id, name FROM exams WHERE school_id = ? AND name LIKE ? LIMIT 8', [schoolId, like]),
  });
});

/* ------------------------------------------------------------------ */
/* Attendance                                                          */
/* ------------------------------------------------------------------ */

router.get('/attendance/register', (req, res) => {
  const { schoolId } = req;
  const classId = String(req.query.class_id ?? '');
  const date = String(req.query.date ?? isoDate());
  if (!classId) throw badRequest('class_id is required');
  const cls = get('SELECT * FROM classes WHERE id = ? AND school_id = ?', [classId, schoolId]);
  if (!cls) throw notFound('Class not found');
  const students = all(
    `SELECT s.id, s.admission_no, s.first_name || ' ' || s.last_name AS name,
            (SELECT status FROM student_attendance a WHERE a.student_id = s.id AND a.date = ?) AS status,
            (SELECT note FROM student_attendance a WHERE a.student_id = s.id AND a.date = ?) AS note
     FROM students s WHERE s.school_id = ? AND s.class_id = ? AND s.status = 'active'
     ORDER BY s.first_name, s.last_name`,
    [date, date, schoolId, classId],
  );
  res.json({ date, class: cls, students });
});

router.post('/attendance/bulk', requirePermission('attendance', 'edit'), (req, res) => {
  const { schoolId, user } = req;
  const classId = String(req.body?.class_id ?? '');
  const date = String(req.body?.date ?? isoDate());
  const records = Array.isArray(req.body?.records) ? req.body.records : [];
  if (!classId) throw badRequest('class_id is required');
  if (!records.length) throw badRequest('No attendance records supplied');
  const allowed = ['present', 'absent', 'late', 'excused'];
  const cls = get('SELECT * FROM classes WHERE id = ? AND school_id = ?', [classId, schoolId]);
  if (!cls) throw notFound('Class not found');
  const now = nowIso();
  const result = tx(() => {
    let saved = 0;
    const absentees = [];
    for (const record of records) {
      const status = allowed.includes(record.status) ? record.status : 'present';
      const student = get('SELECT id, class_id FROM students WHERE id = ? AND school_id = ?', [record.student_id, schoolId]);
      if (!student) continue;
      const existing = get('SELECT id FROM student_attendance WHERE student_id = ? AND date = ?', [record.student_id, date]);
      if (existing) {
        run('UPDATE student_attendance SET status = ?, note = ?, class_id = ?, recorded_by = ?, updated_at = ? WHERE id = ?', [
          status,
          record.note ?? null,
          student.class_id ?? classId,
          user.id,
          now,
          existing.id,
        ]);
      } else {
        run(
          `INSERT INTO student_attendance (id, school_id, student_id, class_id, date, status, note, recorded_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [uuid(), schoolId, record.student_id, student.class_id ?? classId, date, status, record.note ?? null, user.id, now, now],
        );
      }
      saved += 1;
      if (status === 'absent') absentees.push(student.id);
    }
    // Parent notifications for absentees (in-app notification + email outbox).
    for (const studentId of absentees) {
      const guardians = all(
        `SELECT g.user_id, g.full_name, g.email, s.first_name || ' ' || s.last_name AS student_name
         FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id
         JOIN students s ON s.id = sg.student_id
         WHERE sg.student_id = ? AND sg.school_id = ?`,
        [studentId, schoolId],
      );
      for (const guardian of guardians) {
        if (guardian.user_id) {
          notify(schoolId, {
            userId: guardian.user_id,
            studentId,
            title: 'Absence recorded',
            body: `${guardian.student_name} was marked absent on ${date}.`,
            type: 'warning',
            link: '/attendance',
          });
        }
        if (guardian.email) {
          run(
            `INSERT INTO email_outbox (id, school_id, to_email, subject, body, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 'queued', ?, ?)`,
            [
              uuid(),
              schoolId,
              guardian.email,
              `Absence notice - ${guardian.student_name}`,
              `Dear ${guardian.full_name}, ${guardian.student_name} was marked absent on ${date}.`,
              now,
              now,
            ],
          );
        }
      }
    }
    return { saved, absentees: absentees.length };
  });
  audit(req, { action: 'save_attendance', module: 'attendance', entity: 'student_attendance', entityId: classId, details: { date, ...result } });
  res.json({ ok: true, date, class_id: classId, ...result });
});

router.get('/attendance/monthly', (req, res) => {
  const { schoolId } = req;
  const classId = String(req.query.class_id ?? '');
  const month = String(req.query.month ?? isoDate().slice(0, 7));
  if (!/^\d{4}-\d{2}$/.test(month)) throw badRequest('month must be YYYY-MM');
  const from = `${month}-01`;
  const to = `${month}-31`;
  const params = [schoolId, from, to];
  let sql = `SELECT a.student_id, s.admission_no, s.first_name || ' ' || s.last_name AS name,
                    SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) AS present,
                    SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) AS absent,
                    SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END) AS late,
                    SUM(CASE WHEN a.status = 'excused' THEN 1 ELSE 0 END) AS excused
             FROM student_attendance a JOIN students s ON s.id = a.student_id
             WHERE a.school_id = ? AND a.date BETWEEN ? AND ?`;
  if (classId) {
    sql += ' AND s.class_id = ?';
    params.push(classId);
  }
  sql += ' GROUP BY a.student_id ORDER BY name';
  const rows = all(sql, params).map((r) => {
    const total = r.present + r.absent + r.late + r.excused;
    return { ...r, total, rate: total ? round(((r.present + r.late) / total) * 100, 1) : 0 };
  });
  const summary = rows.reduce(
    (acc, r) => ({
      total: acc.total + r.total,
      present: acc.present + r.present,
      absent: acc.absent + r.absent,
      late: acc.late + r.late,
      excused: acc.excused + r.excused,
      students: acc.students + 1,
    }),
    { total: 0, present: 0, absent: 0, late: 0, excused: 0, students: 0 },
  );
  summary.rate = summary.total ? round(((summary.present + summary.late) / summary.total) * 100, 1) : 0;
  res.json({ month, class_id: classId || null, data: rows, summary });
});

/* ------------------------------------------------------------------ */
/* Marks, results, report cards                                        */
/* ------------------------------------------------------------------ */

function examSubjectDetail(schoolId, id) {
  return get(
    `SELECT es.*, e.name AS exam_name, e.status AS exam_status, e.term_id,
            c.name AS class_name, s.name AS subject_name
     FROM exam_subjects es JOIN exams e ON e.id = es.exam_id
     JOIN classes c ON c.id = es.class_id JOIN subjects s ON s.id = es.subject_id
     WHERE es.id = ? AND es.school_id = ?`,
    [id, schoolId],
  );
}

router.get('/marks/sheet', (req, res) => {
  const { schoolId } = req;
  const examSubjectId = String(req.query.exam_subject_id ?? '');
  const detail = examSubjectDetail(schoolId, examSubjectId);
  if (!detail) throw notFound('Exam subject not found');
  const students = all(
    `SELECT s.id, s.admission_no, s.first_name || ' ' || s.last_name AS name,
            m.marks_obtained, m.grade, m.remarks
     FROM students s
     LEFT JOIN marks m ON m.student_id = s.id AND m.exam_subject_id = ?
     WHERE s.school_id = ? AND s.class_id = ? AND s.status = 'active'
     ORDER BY s.first_name, s.last_name`,
    [examSubjectId, schoolId, detail.class_id],
  );
  res.json({ exam_subject: detail, students });
});

router.post('/marks/bulk', requirePermission('exams', 'edit'), (req, res) => {
  const { schoolId, user } = req;
  const examSubjectId = String(req.body?.exam_subject_id ?? '');
  const records = Array.isArray(req.body?.records) ? req.body.records : [];
  const detail = examSubjectDetail(schoolId, examSubjectId);
  if (!detail) throw notFound('Exam subject not found');
  if (!records.length) throw badRequest('No marks supplied');
  const now = nowIso();
  const scale = defaultGradeScaleId(schoolId);
  const result = tx(() => {
    let saved = 0;
    for (const record of records) {
      if (record.marks_obtained === '' || record.marks_obtained === null || record.marks_obtained === undefined) continue;
      const value = Number(record.marks_obtained);
      if (!Number.isFinite(value) || value < 0 || value > Number(detail.max_marks)) {
        throw badRequest(`Marks must be between 0 and ${detail.max_marks}`);
      }
      const student = get('SELECT id FROM students WHERE id = ? AND school_id = ?', [record.student_id, schoolId]);
      if (!student) continue;
      const percent = (value / Number(detail.max_marks)) * 100;
      const grade = gradeForPercent(schoolId, percent);
      const existing = get('SELECT id FROM marks WHERE exam_subject_id = ? AND student_id = ?', [examSubjectId, record.student_id]);
      if (existing) {
        run('UPDATE marks SET marks_obtained = ?, grade = ?, remarks = ?, entered_by = ?, updated_at = ? WHERE id = ?', [
          value,
          grade?.grade ?? null,
          record.remarks ?? null,
          user.id,
          now,
          existing.id,
        ]);
      } else {
        run(
          `INSERT INTO marks (id, school_id, exam_subject_id, student_id, marks_obtained, grade, remarks, entered_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [uuid(), schoolId, examSubjectId, record.student_id, value, grade?.grade ?? null, record.remarks ?? null, user.id, now, now],
        );
      }
      saved += 1;
    }
    return { saved, grade_scale_id: scale };
  });
  audit(req, { action: 'save_marks', module: 'exams', entity: 'marks', entityId: examSubjectId, details: result });
  res.json({ ok: true, ...result });
});

function buildResults(schoolId, examId, classId) {
  const exam = get('SELECT * FROM exams WHERE id = ? AND school_id = ?', [examId, schoolId]);
  if (!exam) throw notFound('Exam not found');
  const subjects = all(
    `SELECT es.id, es.max_marks, es.pass_marks, s.name AS subject_name, s.id AS subject_id
     FROM exam_subjects es JOIN subjects s ON s.id = es.subject_id
     WHERE es.exam_id = ? AND es.class_id = ? AND es.school_id = ? ORDER BY s.name`,
    [examId, classId, schoolId],
  );
  const students = all(
    `SELECT id, admission_no, first_name || ' ' || last_name AS name FROM students
     WHERE school_id = ? AND class_id = ? AND status = 'active' ORDER BY first_name`,
    [schoolId, classId],
  );
  const marks = all(
    `SELECT m.*, es.subject_id, es.max_marks FROM marks m JOIN exam_subjects es ON es.id = m.exam_subject_id
     WHERE m.school_id = ? AND es.exam_id = ? AND es.class_id = ?`,
    [schoolId, examId, classId],
  );
  const byStudent = new Map();
  for (const m of marks) {
    if (!byStudent.has(m.student_id)) byStudent.set(m.student_id, new Map());
    byStudent.get(m.student_id).set(m.subject_id, m);
  }
  const maxTotal = subjects.reduce((sum, s) => sum + Number(s.max_marks), 0) || 1;
  const rows = students.map((student) => {
    const studentMarks = byStudent.get(student.id) ?? new Map();
    let obtained = 0;
    let entered = 0;
    const cells = subjects.map((subject) => {
      const mark = studentMarks.get(subject.subject_id);
      if (mark) {
        obtained += Number(mark.marks_obtained);
        entered += 1;
      }
      return {
        exam_subject_id: subject.id,
        subject: subject.subject_name,
        max_marks: Number(subject.max_marks),
        marks_obtained: mark ? Number(mark.marks_obtained) : null,
        grade: mark?.grade ?? null,
      };
    });
    const percent = entered ? round((obtained / maxTotal) * 100, 1) : 0;
    const grade = entered ? gradeForPercent(schoolId, percent) : null;
    return {
      student_id: student.id,
      admission_no: student.admission_no,
      name: student.name,
      cells,
      obtained: round(obtained),
      max_total: maxTotal,
      percent,
      grade: grade?.grade ?? null,
      points: grade?.points ?? null,
      remark: grade?.remark ?? null,
      entered,
      total_subjects: subjects.length,
    };
  });
  const ranked = [...rows].filter((r) => r.entered > 0).sort((a, b) => b.percent - a.percent);
  ranked.forEach((row, index) => {
    row.rank = index + 1;
  });
  const average = ranked.length ? round(ranked.reduce((s, r) => s + r.percent, 0) / ranked.length, 1) : 0;
  return { exam, subjects, rows, average, ranked_count: ranked.length, class_id: classId };
}

router.get('/results', (req, res) => {
  const { schoolId } = req;
  const examId = String(req.query.exam_id ?? '');
  const classId = String(req.query.class_id ?? '');
  if (!examId || !classId) throw badRequest('exam_id and class_id are required');
  const payload = buildResults(schoolId, examId, classId);
  res.json({ ...payload, class: get('SELECT id, name FROM classes WHERE id = ?', [classId]) });
});

router.get('/report-card/:studentId', (req, res) => {
  const { schoolId } = req;
  const student = get(
    `SELECT s.*, s.first_name || ' ' || s.last_name AS name, c.name AS class_name
     FROM students s LEFT JOIN classes c ON c.id = s.class_id
     WHERE s.id = ? AND s.school_id = ?`,
    [req.params.studentId, schoolId],
  );
  if (!student) throw notFound('Student not found');
  const scope = isPortal(req.user) ? portalStudentIds(req.user) : null;
  if (scope && !scope.includes(student.id)) throw forbidden('You can only view your own records');
  const examId = String(req.query.exam_id ?? '');
  const exam = examId
    ? get('SELECT * FROM exams WHERE id = ? AND school_id = ?', [examId, schoolId])
    : get('SELECT * FROM exams WHERE school_id = ? ORDER BY COALESCE(start_date, created_at) DESC LIMIT 1', [schoolId]);
  if (!exam) throw notFound('No examination found for this school');
  const marks = all(
    `SELECT m.marks_obtained, m.grade, m.remarks, es.max_marks, sub.name AS subject
     FROM marks m JOIN exam_subjects es ON es.id = m.exam_subject_id
     JOIN subjects sub ON sub.id = es.subject_id
     WHERE m.student_id = ? AND es.exam_id = ? AND m.school_id = ? ORDER BY sub.name`,
    [student.id, exam.id, schoolId],
  );
  const maxTotal = marks.reduce((s, m) => s + Number(m.max_marks), 0);
  const obtained = marks.reduce((s, m) => s + Number(m.marks_obtained), 0);
  const percent = maxTotal ? round((obtained / maxTotal) * 100, 1) : 0;
  const grade = marks.length ? gradeForPercent(schoolId, percent) : null;
  const classRank = student.class_id
    ? (() => {
        const rows = buildResults(schoolId, exam.id, student.class_id).rows;
        const entry = rows.find((r) => r.student_id === student.id);
        return entry?.rank ?? null;
      })()
    : null;
  const attendance = attendanceSummary(schoolId, '0000-01-01', '9999-12-31');
  const studentAttendance = all(
    `SELECT status, COUNT(*) AS c FROM student_attendance WHERE student_id = ? AND school_id = ? GROUP BY status`,
    [student.id, schoolId],
  ).reduce(
    (acc, row) => {
      acc[row.status] = Number(row.c);
      acc.total += Number(row.c);
      return acc;
    },
    { present: 0, absent: 0, late: 0, excused: 0, total: 0 },
  );
  res.json({
    school: get('SELECT * FROM schools WHERE id = ?', [schoolId]),
    student,
    exam,
    marks,
    summary: {
      obtained: round(obtained),
      max_total: maxTotal,
      percent,
      grade: grade?.grade ?? null,
      remark: grade?.remark ?? null,
      points: grade?.points ?? null,
      rank: classRank,
      attendance: studentAttendance,
      school_attendance_rate: attendance.rate,
    },
    generated_at: nowIso(),
  });
});

router.get('/transcript/:studentId', (req, res) => {
  const { schoolId } = req;
  const student = get(
    `SELECT s.*, s.first_name || ' ' || s.last_name AS name FROM students s WHERE s.id = ? AND s.school_id = ?`,
    [req.params.studentId, schoolId],
  );
  if (!student) throw notFound('Student not found');
  const scope = isPortal(req.user) ? portalStudentIds(req.user) : null;
  if (scope && !scope.includes(student.id)) throw forbidden('You can only view your own records');
  const rows = all(
    `SELECT e.id AS exam_id, e.name AS exam_name, e.type, e.start_date, t.name AS term_name,
            sub.name AS subject, m.marks_obtained, es.max_marks, m.grade
     FROM marks m JOIN exam_subjects es ON es.id = m.exam_subject_id
     JOIN exams e ON e.id = es.exam_id JOIN subjects sub ON sub.id = es.subject_id
     LEFT JOIN terms t ON t.id = e.term_id
     WHERE m.student_id = ? AND m.school_id = ?
     ORDER BY COALESCE(e.start_date, e.created_at), sub.name`,
    [student.id, schoolId],
  );
  const grouped = new Map();
  for (const row of rows) {
    if (!grouped.has(row.exam_id)) {
      grouped.set(row.exam_id, {
        exam_id: row.exam_id,
        exam_name: row.exam_name,
        type: row.type,
        term: row.term_name,
        start_date: row.start_date,
        subjects: [],
      });
    }
    const group = grouped.get(row.exam_id);
    group.subjects.push(row);
    group.total = round((group.total ?? 0) + Number(row.marks_obtained));
    group.max_total = round((group.max_total ?? 0) + Number(row.max_marks));
  }
  const exams = [...grouped.values()].map((g) => ({
    ...g,
    percent: g.max_total ? round((g.total / g.max_total) * 100, 1) : 0,
    grade: g.max_total ? gradeForPercent(schoolId, (g.total / g.max_total) * 100)?.grade ?? null : null,
  }));
  res.json({
    school: get('SELECT * FROM schools WHERE id = ?', [schoolId]),
    student,
    exams,
    generated_at: nowIso(),
  });
});

/* ------------------------------------------------------------------ */
/* Promotion and transfers                                             */
/* ------------------------------------------------------------------ */

router.post('/students/promote', requirePermission('students', 'approve'), (req, res) => {
  const { schoolId, user } = req;
  const toClassId = String(req.body?.to_class_id ?? '');
  const toSectionId = req.body?.to_section_id ? String(req.body.to_section_id) : null;
  const ids = Array.isArray(req.body?.student_ids) ? req.body.student_ids : [];
  const note = req.body?.note ? String(req.body.note).slice(0, 500) : null;
  if (!toClassId || !ids.length) throw badRequest('to_class_id and student_ids are required');
  const target = get('SELECT * FROM classes WHERE id = ? AND school_id = ?', [toClassId, schoolId]);
  if (!target) throw notFound('Target class not found');
  const now = nowIso();
  const moved = tx(() => {
    let count = 0;
    for (const id of ids) {
      const student = get('SELECT id, class_id FROM students WHERE id = ? AND school_id = ?', [id, schoolId]);
      if (!student) continue;
      run('UPDATE students SET class_id = ?, section_id = ?, updated_at = ? WHERE id = ?', [toClassId, toSectionId, now, id]);
      run(
        `INSERT INTO student_history (id, school_id, student_id, event_type, from_class_id, to_class_id, note, effective_date, created_by, created_at, updated_at)
         VALUES (?, ?, ?, 'promotion', ?, ?, ?, ?, ?, ?, ?)`,
        [uuid(), schoolId, id, student.class_id ?? null, toClassId, note, isoDate(), user.id, now, now],
      );
      count += 1;
    }
    return count;
  });
  audit(req, { action: 'promote_students', module: 'students', entity: 'classes', entityId: toClassId, details: { count: moved } });
  res.json({ ok: true, promoted: moved });
});

router.post('/students/:id/transfer', requirePermission('students', 'edit'), (req, res) => {
  const { schoolId, user } = req;
  const student = get('SELECT * FROM students WHERE id = ? AND school_id = ?', [req.params.id, schoolId]);
  if (!student) throw notFound('Student not found');
  const toClassId = req.body?.to_class_id ? String(req.body.to_class_id) : null;
  const note = req.body?.note ? String(req.body.note).slice(0, 500) : null;
  if (!toClassId && !note) throw badRequest('Provide a target class or a transfer note');
  if (toClassId) {
    const target = get('SELECT id FROM classes WHERE id = ? AND school_id = ?', [toClassId, schoolId]);
    if (!target) throw notFound('Target class not found');
  }
  const now = nowIso();
  tx(() => {
    if (toClassId) run('UPDATE students SET class_id = ?, section_id = NULL, updated_at = ? WHERE id = ?', [toClassId, now, student.id]);
    run(
      `INSERT INTO student_history (id, school_id, student_id, event_type, from_class_id, to_class_id, note, effective_date, created_by, created_at, updated_at)
       VALUES (?, ?, ?, 'transfer', ?, ?, ?, ?, ?, ?, ?)`,
      [uuid(), schoolId, student.id, student.class_id ?? null, toClassId, note, isoDate(), user.id, now, now],
    );
  });
  audit(req, { action: 'transfer_student', module: 'students', entity: 'students', entityId: student.id, details: { toClassId } });
  res.json({ ok: true, student: get('SELECT * FROM students WHERE id = ?', [student.id]) });
});

/* ------------------------------------------------------------------ */
/* Notifications                                                       */
/* ------------------------------------------------------------------ */

router.get('/notifications/mine', (req, res) => {
  const ids = portalStudentIds(req.user);
  const rows = ids.length
    ? all(
        `SELECT * FROM notifications WHERE user_id = ? OR (student_id IS NOT NULL AND student_id IN (${ids.map(() => '?').join(',')}))
         ORDER BY created_at DESC LIMIT 50`,
        [req.user.id, ...ids],
      )
    : all('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50', [req.user.id]);
  res.json({ data: rows, unread: rows.filter((r) => !r.read_at).length });
});

router.post('/notifications/read', (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const now = nowIso();
  if (ids.length) {
    run(
      `UPDATE notifications SET read_at = ? WHERE user_id = ? AND id IN (${ids.map(() => '?').join(',')})`,
      [now, req.user.id, ...ids],
    );
  } else {
    run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', [now, req.user.id]);
  }
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Appearance settings                                                 */
/* ------------------------------------------------------------------ */

router.get('/settings/theme', (req, res) => {
  res.json({ theme: themeForSchool(req.schoolId), presets: PRESETS, fonts: FONTS, defaults: DEFAULT_THEME });
});

router.put('/settings/theme', requirePermission('settings', 'manage'), (req, res) => {
  const schoolId = req.schoolId ?? null;
  if (!schoolId && !req.user.is_platform) throw forbidden();
  const incoming = req.body?.theme ?? req.body;
  const saved = saveTheme(schoolId, sanitizeTheme(incoming, DEFAULT_THEME), req.user.id);
  audit(req, { action: 'update_theme', module: 'settings', entity: 'app_settings', entityId: schoolId, details: { name: saved.name, mode: saved.mode } });
  res.json({ ok: true, theme: saved });
});

router.post('/settings/theme/reset', requirePermission('settings', 'manage'), (req, res) => {
  const preset = req.body?.preset ? presetTheme(String(req.body.preset)) : null;
  const saved = saveTheme(req.schoolId ?? null, preset ?? DEFAULT_THEME, req.user.id);
  audit(req, { action: 'reset_theme', module: 'settings', entity: 'app_settings', entityId: req.schoolId, details: { preset: req.body?.preset ?? 'default' } });
  res.json({ ok: true, theme: saved });
});

router.put('/settings/school', requirePermission('settings', 'edit'), (req, res) => {
  const { schoolId } = req;
  const school = get('SELECT * FROM schools WHERE id = ?', [schoolId]);
  if (!school) throw notFound('School not found');
  const allowed = ['name', 'email', 'phone', 'address', 'logo_url', 'motto', 'principal_name', 'currency', 'timezone'];
  const updates = [];
  const params = [];
  for (const key of allowed) {
    if (req.body?.[key] !== undefined) {
      updates.push(`${key} = ?`);
      params.push(String(req.body[key]).slice(0, 300));
    }
  }
  if (!updates.length) throw badRequest('No school fields supplied');
  params.push(nowIso(), schoolId);
  run(`UPDATE schools SET ${updates.join(', ')}, updated_at = ? WHERE id = ?`, params);
  audit(req, { action: 'update_school', module: 'settings', entity: 'schools', entityId: schoolId });
  res.json({ ok: true, school: get('SELECT * FROM schools WHERE id = ?', [schoolId]) });
});

router.get('/settings/email-outbox', requirePermission('settings', 'view'), (req, res) => {
  const rows = all(
    'SELECT id, to_email, subject, status, error, sent_at, created_at FROM email_outbox WHERE school_id = ? ORDER BY created_at DESC LIMIT 100',
    [req.schoolId],
  );
  res.json({
    data: rows,
    smtp_configured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER),
    queued: rows.filter((r) => r.status === 'queued').length,
  });
});

export default router;
