export function money(value, currency = 'USD') {
  const amount = Number(value) || 0;
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || 'USD', maximumFractionDigits: 2 }).format(amount);
  } catch {
    return amount.toFixed(2);
  }
}

export function number(value) {
  return new Intl.NumberFormat().format(Number(value) || 0);
}

export function percent(value, digits = 1) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '—';
  return `${amount.toFixed(digits)}%`;
}

export function dateOnly(value) {
  if (!value) return '—';
  const parsed = new Date(String(value).length <= 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: '2-digit' });
}

export function dateTime(value) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleString(undefined, { year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function bytes(value) {
  const size = Number(value) || 0;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${(size / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function titleize(value) {
  return String(value ?? '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase())
    .trim();
}

export function initials(name) {
  return String(name || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

/** Attendance summary objects may expose a rate directly or only counts. */
export function rateOf(summary) {
  if (!summary) return 0;
  if (Number.isFinite(Number(summary.rate))) return Number(summary.rate);
  const total = Number(summary.total) || 0;
  if (!total) return 0;
  const present = Number(summary.present) || 0;
  const late = Number(summary.late) || 0;
  return Math.round(((present + late) * 1000) / total) / 10;
}

export function statusTone(status) {
  const value = String(status || '').toLowerCase();
  if (['active', 'present', 'paid', 'approved', 'issued', 'completed', 'excellent', 'pass', 'returned', 'published', 'sent'].includes(value)) return 'success';
  if (['pending', 'late', 'partial', 'draft', 'probation', 'on_leave', 'in_progress', 'reserved'].includes(value)) return 'warning';
  if (['inactive', 'absent', 'overdue', 'rejected', 'cancelled', 'failed', 'lost', 'suspended', 'terminated', 'expired'].includes(value)) return 'danger';
  return 'muted';
}
