/**
 * Cross-table business rules. Every function runs inside the caller's
 * transaction so related records stay consistent.
 */
import { all, get, run, uuid, nowIso } from './db.js';
import { ApiError, money, daysBetween, isoDate } from './util.js';

export function defaultGradeScaleId(schoolId) {
  const row =
    get('SELECT id FROM grade_scales WHERE school_id = ? AND is_default = 1', [schoolId]) ??
    get('SELECT id FROM grade_scales WHERE school_id = ? ORDER BY created_at ASC LIMIT 1', [schoolId]);
  return row?.id ?? null;
}

export function gradeForPercent(schoolId, percent) {
  const scaleId = defaultGradeScaleId(schoolId);
  if (!scaleId) return null;
  const bands = all(
    'SELECT * FROM grades WHERE grade_scale_id = ? AND school_id = ? ORDER BY min_percent DESC',
    [scaleId, schoolId],
  );
  const value = Number(percent);
  const band = bands.find((b) => value >= Number(b.min_percent) && value <= Number(b.max_percent));
  return band ? { grade: band.grade, points: Number(band.points), remark: band.remark } : null;
}

export function recalcStudentFee(schoolId, feeId) {
  if (!feeId) return;
  const fee = get('SELECT * FROM student_fees WHERE id = ? AND school_id = ?', [feeId, schoolId]);
  if (!fee) return;
  const paid = money(
    Number(
      get('SELECT COALESCE(SUM(amount), 0) AS c FROM payments WHERE student_fee_id = ? AND school_id = ?', [
        feeId,
        schoolId,
      ])?.c ?? 0,
    ),
  );
  const payable = money(Number(fee.total_amount) - Number(fee.discount ?? 0));
  const balance = money(Math.max(0, payable - paid));
  let status = 'unpaid';
  if (fee.status === 'waived') status = 'waived';
  else if (balance <= 0) status = 'paid';
  else if (paid > 0) status = 'partial';
  run(
    'UPDATE student_fees SET amount_paid = ?, balance = ?, status = ?, updated_at = ? WHERE id = ?',
    [paid, balance, status, nowIso(), feeId],
  );
}

function nextReceiptNo(schoolId) {
  const day = isoDate().replace(/-/g, '');
  const n = Number(
    get('SELECT COUNT(*) AS c FROM payments WHERE school_id = ? AND receipt_no LIKE ?', [schoolId, `RCPT-${day}-%`])?.c ??
      0,
  );
  return `RCPT-${day}-${String(n + 1).padStart(4, '0')}`;
}

function notify(schoolId, userId, { title, body, type = 'info', link = null }) {
  run(
    `INSERT INTO notifications (id, school_id, user_id, title, body, type, link, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [uuid(), schoolId, userId, title, body ?? null, type, link, nowIso(), nowIso()],
  );
}

const ROLE_AUDIENCE = {
  students: ['student'],
  parents: ['parent'],
  teachers: ['teacher', 'class_teacher', 'subject_teacher'],
  staff: [
    'teacher',
    'class_teacher',
    'subject_teacher',
    'principal',
    'vice_principal',
    'school_admin',
    'school_super_admin',
    'academic_director',
    'accountant',
    'cashier',
    'finance_manager',
    'hr_manager',
    'librarian',
    'transport_manager',
    'inventory_manager',
    'it_admin',
    'receptionist',
    'school_nurse',
    'exam_officer',
    'academic_coordinator',
    'school_secretary',
  ],
};

/* ------------------------------------------------------------ create phase */

export function prepareCreate(key, values, ctx) {
  const { schoolId, user } = ctx;
  const out = { ...values };
  if (key === 'students' && !out.admission_no) {
    const year = new Date().getFullYear();
    const n = Number(
      get('SELECT COUNT(*) AS c FROM students WHERE school_id = ?', [schoolId])?.c ?? 0,
    );
    out.admission_no = `ADM-${year}-${String(n + 1).padStart(4, '0')}`;
  }
  if (key === 'students' && !out.enrollment_date) out.enrollment_date = isoDate();
  if (key === 'student_fees') {
    const total = Number(out.total_amount ?? 0);
    const discount = Number(out.discount ?? 0);
    out.amount_paid = 0;
    out.balance = money(Math.max(0, total - discount));
    out.status = out.status ?? 'unpaid';
  }
  if (key === 'payments') {
    if (!out.receipt_no) out.receipt_no = nextReceiptNo(schoolId);
    if (!out.paid_at) out.paid_at = isoDate();
  }
  if (key === 'books') {
    if (out.copies_available === undefined || out.copies_available === null) {
      out.copies_available = Number(out.copies_total ?? 1);
    }
  }
  if (key === 'book_loans') {
    if (!out.issued_at) out.issued_at = isoDate();
    if (!out.due_date) {
      const due = new Date();
      due.setDate(due.getDate() + 14);
      out.due_date = isoDate(due);
    }
    out.status = out.returned_at ? 'returned' : 'issued';
  }
  if (key === 'marks') {
    const examSubject = get('SELECT * FROM exam_subjects WHERE id = ? AND school_id = ?', [
      out.exam_subject_id,
      schoolId,
    ]);
    if (!examSubject) throw new ApiError(400, 'Exam subject not found in this school');
    const obtained = Number(out.marks_obtained ?? 0);
    if (obtained > Number(examSubject.max_marks)) {
      throw new ApiError(400, `Marks cannot exceed the maximum of ${examSubject.max_marks}`);
    }
    const percent = (obtained / Number(examSubject.max_marks || 1)) * 100;
    const graded = gradeForPercent(schoolId, percent);
    if (graded) out.grade = graded.grade;
  }
  if (key === 'announcements' && !out.published_at) out.published_at = nowIso();
  if (key === 'leave_requests') {
    out.days = Number(out.days ?? 0) || daysBetween(out.start_date, out.end_date) + 1;
    if (user && out.status === 'approved') {
      out.approved_by = user.id;
      out.decided_at = nowIso();
    }
  }
  if (key === 'expenses' && out.status === 'approved' && user) out.approved_by = user.id;
  if (key === 'purchases' && out.status === 'approved' && user) out.approved_by = user.id;
  return out;
}

export function afterCreate(key, row, ctx) {
  const { schoolId } = ctx;
  if (key === 'payments' && row.student_fee_id) recalcStudentFee(schoolId, row.student_fee_id);
  if (key === 'book_loans' && row.status === 'issued') {
    run(
      'UPDATE books SET copies_available = MAX(0, copies_available - 1), updated_at = ? WHERE id = ?',
      [nowIso(), row.book_id],
    );
  }
  if (key === 'stock_movements') {
    const asset = get('SELECT * FROM assets WHERE id = ? AND school_id = ?', [row.asset_id, schoolId]);
    if (asset) {
      const qty = Number(row.quantity);
      const delta = row.type === 'out' ? -qty : qty;
      run('UPDATE assets SET quantity = MAX(0, quantity + ?), updated_at = ? WHERE id = ?', [
        delta,
        nowIso(),
        asset.id,
      ]);
    }
  }
  if (key === 'announcements') {
    let roleKeys = ROLE_AUDIENCE[row.audience] ?? null;
    let users = [];
    if (roleKeys) {
      users = all(
        `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
         WHERE u.school_id = ? AND u.status = 'active' AND r.key IN (${roleKeys.map(() => '?').join(',')})`,
        [schoolId, ...roleKeys],
      );
    } else {
      users = all("SELECT id FROM users WHERE school_id = ? AND status = 'active'", [schoolId]);
    }
    for (const u of users.slice(0, 500)) {
      notify(schoolId, u.id, {
        title: row.title,
        body: String(row.body ?? '').slice(0, 280),
        type: row.priority === 'urgent' ? 'error' : row.priority === 'high' ? 'warning' : 'info',
        link: '/announcements',
      });
    }
  }
  if (key === 'messages' && row.recipient_id) {
    notify(schoolId, row.recipient_id, {
      title: `New message${row.subject ? `: ${row.subject}` : ''}`,
      body: String(row.body ?? '').slice(0, 200),
      type: 'info',
      link: '/messages',
    });
  }
}

/* ------------------------------------------------------------ update phase */

export function prepareUpdate(key, values, existing, ctx) {
  const out = { ...values };
  if (key === 'student_fees') {
    const total = Number(out.total_amount ?? existing.total_amount ?? 0);
    const discount = Number(out.discount ?? existing.discount ?? 0);
    const paid = Number(existing.amount_paid ?? 0);
    out.balance = money(Math.max(0, total - discount - paid));
    if (existing.status !== 'waived') {
      out.status = out.balance <= 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
    }
  }
  if (key === 'payments') {
    if (out.amount !== undefined && existing.student_fee_id) {
      const otherPaid = Number(
        get(
          'SELECT COALESCE(SUM(amount), 0) AS c FROM payments WHERE student_fee_id = ? AND id <> ?',
          [existing.student_fee_id, existing.id],
        )?.c ?? 0,
      );
      const fee = get('SELECT * FROM student_fees WHERE id = ?', [existing.student_fee_id]);
      if (fee) {
        const payable = Number(fee.total_amount) - Number(fee.discount ?? 0);
        if (money(otherPaid + Number(out.amount)) > money(payable) + 0.001) {
          throw new ApiError(400, 'Payment exceeds the outstanding balance for this fee');
        }
      }
    }
  }
  if (key === 'book_loans' && out.returned_at && !existing.returned_at) {
    out.status = 'returned';
    const late = daysBetween(existing.due_date, out.returned_at);
    if (late > 0) {
      out.fine_amount = money(late * 1);
    }
  }
  if (key === 'marks') {
    const examSubject = get('SELECT * FROM exam_subjects WHERE id = ? AND school_id = ?', [
      out.exam_subject_id ?? existing.exam_subject_id,
      ctx.schoolId,
    ]);
    if (examSubject) {
      const obtained = Number(out.marks_obtained ?? existing.marks_obtained ?? 0);
      if (obtained > Number(examSubject.max_marks)) {
        throw new ApiError(400, `Marks cannot exceed the maximum of ${examSubject.max_marks}`);
      }
      const graded = gradeForPercent(ctx.schoolId, (obtained / Number(examSubject.max_marks || 1)) * 100);
      if (graded) out.grade = graded.grade;
    }
  }
  if (key === 'leave_requests' && out.status && out.status !== existing.status) {
    if (out.status === 'approved' || out.status === 'rejected') {
      out.approved_by = ctx.user?.id ?? existing.approved_by;
      out.decided_at = nowIso();
    }
  }
  if ((key === 'expenses' || key === 'purchases') && out.status === 'approved' && existing.status !== 'approved') {
    out.approved_by = ctx.user?.id ?? null;
  }
  return out;
}

export function afterUpdate(key, row, previous, ctx) {
  const { schoolId } = ctx;
  if (key === 'payments') {
    if (previous.student_fee_id) recalcStudentFee(schoolId, previous.student_fee_id);
    if (row.student_fee_id && row.student_fee_id !== previous.student_fee_id) {
      recalcStudentFee(schoolId, row.student_fee_id);
    }
  }
  if (key === 'book_loans' && row.returned_at && !previous.returned_at) {
    run('UPDATE books SET copies_available = copies_available + 1, updated_at = ? WHERE id = ?', [
      nowIso(),
      row.book_id,
    ]);
  }
  if (key === 'stock_movements') {
    const asset = get('SELECT * FROM assets WHERE id = ? AND school_id = ?', [row.asset_id, schoolId]);
    if (asset) {
      const before = previous.type === 'out' ? -Number(previous.quantity) : Number(previous.quantity);
      const after = row.type === 'out' ? -Number(row.quantity) : Number(row.quantity);
      run('UPDATE assets SET quantity = MAX(0, quantity - ? + ?), updated_at = ? WHERE id = ?', [
        before,
        after,
        nowIso(),
        asset.id,
      ]);
    }
  }
}

/* ------------------------------------------------------------ delete phase */

export function prepareDelete(key, existing) {
  if (key === 'schools') throw new ApiError(400, 'Schools cannot be deleted from this screen');
}

export function afterDelete(key, existing, ctx) {
  const { schoolId } = ctx;
  if (key === 'payments' && existing.student_fee_id) recalcStudentFee(schoolId, existing.student_fee_id);
  if (key === 'book_loans' && existing.status === 'issued') {
    run('UPDATE books SET copies_available = copies_available + 1, updated_at = ? WHERE id = ?', [
      nowIso(),
      existing.book_id,
    ]);
  }
  if (key === 'stock_movements') {
    const delta = existing.type === 'out' ? Number(existing.quantity) : -Number(existing.quantity);
    run('UPDATE assets SET quantity = MAX(0, quantity + ?), updated_at = ? WHERE id = ?', [
      delta,
      nowIso(),
      existing.asset_id,
    ]);
  }
}

export { notify };
