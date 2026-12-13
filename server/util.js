/** Shared HTTP helpers: errors, validation, pagination and CSV. */

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const badRequest = (message, details) => new ApiError(400, message, details);
export const forbidden = (message = 'You do not have permission to perform this action') =>
  new ApiError(403, message);
export const notFound = (message = 'Record not found') => new ApiError(404, message);
export const conflict = (message) => new ApiError(409, message);

export const isoDate = (d = new Date()) => new Date(d).toISOString().slice(0, 10);

export function todayIso() {
  return isoDate();
}

export function parsePaging(query) {
  const rawPage = query.page ?? query.pageIndex ?? '1';
  const rawSize = query.page_size ?? query.pageSize ?? '20';
  const page = Math.max(1, Number.parseInt(rawPage, 10) || 1);
  const pageSize = Math.min(200, Math.max(1, Number.parseInt(rawSize, 10) || 20));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Validates one field against its column definition. Returns {ok, value, error}. */
export function validateField(name, def, raw) {
  if (raw === undefined) return { ok: true, skip: true };
  if (raw === null || raw === '') {
    if (def.required) return { ok: false, error: `${def.label ?? name} is required` };
    return { ok: true, value: null };
  }
  switch (def.type) {
    case 'integer':
    case 'number': {
      const num = Number(raw);
      if (!Number.isFinite(num)) return { ok: false, error: `${def.label ?? name} must be a number` };
      if (def.min !== undefined && num < def.min) {
        return { ok: false, error: `${def.label ?? name} must be at least ${def.min}` };
      }
      if (def.max !== undefined && num > def.max) {
        return { ok: false, error: `${def.label ?? name} must be at most ${def.max}` };
      }
      return { ok: true, value: def.type === 'integer' ? Math.trunc(num) : num };
    }
    case 'boolean':
      return { ok: true, value: raw === true || raw === 1 || raw === '1' || raw === 'true' ? 1 : 0 };
    case 'enum': {
      const allowed = def.values ?? [];
      if (allowed.length && !allowed.includes(String(raw))) {
        return { ok: false, error: `${def.label ?? name} must be one of: ${allowed.join(', ')}` };
      }
      return { ok: true, value: String(raw) };
    }
    case 'email': {
      const value = String(raw).trim();
      if (!EMAIL_RE.test(value)) return { ok: false, error: `${def.label ?? name} must be a valid email` };
      return { ok: true, value };
    }
    case 'date': {
      const value = String(raw).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return { ok: false, error: `${def.label ?? name} must be a date (YYYY-MM-DD)` };
      }
      return { ok: true, value };
    }
    case 'time': {
      const value = String(raw);
      if (!/^\d{2}:\d{2}(:\d{2})?$/.test(value)) {
        return { ok: false, error: `${def.label ?? name} must be a time (HH:MM)` };
      }
      return { ok: true, value };
    }
    case 'ref':
      return { ok: true, value: String(raw) };
    case 'json':
      return { ok: true, value: typeof raw === 'string' ? raw : JSON.stringify(raw) };
    default: {
      const value = String(raw).trim();
      if (def.maxLength && value.length > def.maxLength) {
        return { ok: false, error: `${def.label ?? name} is too long` };
      }
      return { ok: true, value };
    }
  }
}

export function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function toCsv(rows, columns) {
  const header = columns.map((c) => csvEscape(c.label ?? c.key)).join(',');
  const body = rows
    .map((row) => columns.map((c) => csvEscape(row[c.key])).join(','))
    .join('\n');
  return `${header}\n${body}`;
}

export function money(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function daysBetween(from, to) {
  const a = new Date(from);
  const b = new Date(to);
  return Math.max(0, Math.round((b - a) / 86400000));
}

export function requireFields(body, fields) {
  const missing = fields.filter((f) => body[f] === undefined || body[f] === null || body[f] === '');
  if (missing.length) throw badRequest(`Missing required fields: ${missing.join(', ')}`);
}
