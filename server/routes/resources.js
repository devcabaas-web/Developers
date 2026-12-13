import express from 'express';
import { RESOURCES, displayLabel } from '../resources.js';
import { all, get, run, uuid, nowIso, tx } from '../db.js';
import {
  prepareCreate,
  afterCreate,
  prepareUpdate,
  afterUpdate,
  prepareDelete,
  afterDelete,
} from '../business.js';
import { ApiError, badRequest, conflict, notFound, parsePaging, validateField, toCsv } from '../util.js';
import { audit, portalStudentIds } from '../security.js';
import { hasPermission } from '../permissions.js';

const router = express.Router();
const PORTAL_READONLY = new Set(['messages', 'notifications']);

const METHOD_ACTION = { GET: 'view', POST: 'create', PATCH: 'edit', PUT: 'edit', DELETE: 'delete' };

export function isPortalUser(user) {
  return user?.role_category === 'portal' || ['student', 'parent'].includes(user?.role_key);
}

function ensurePerm(req, module, action) {
  if (!hasPermission(req.user.permissions, module, action)) {
    throw new ApiError(403, `Your role (${req.user.role_name}) is not allowed to ${action} ${module}`);
  }
}

function resolveResource(key) {
  const resource = RESOURCES[key];
  if (!resource) throw notFound(`Unknown resource: ${key}`);
  return resource;
}

function requireTenant(req) {
  if (!req.schoolId) throw badRequest('Select a school first (X-School-Id header)');
  return req.schoolId;
}

/* ------------------------------------------------------------------ helpers */

function validateRefs(resource, values, schoolId) {
  for (const [key, def] of Object.entries(resource.columns)) {
    if (def.type !== 'ref') continue;
    const value = values[key];
    if (value === undefined || value === null) continue;
    const row = get(`SELECT id FROM ${def.ref} WHERE id = ? AND school_id = ?`, [value, schoolId]);
    if (!row) throw badRequest(`${def.label} does not exist in this school`);
  }
}

export function validateResource(resource, body, { partial = false, schoolId }) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('A JSON object body is required');
  }
  const values = {};
  const errors = [];
  for (const [key, def] of Object.entries(resource.columns)) {
    const provided = Object.prototype.hasOwnProperty.call(body, key);
    if (!provided) {
      if (!partial && def.default !== undefined) values[key] = def.default;
      else if (!partial && def.required) errors.push(`${def.label} is required`);
      continue;
    }
    const result = validateField(key, def, body[key]);
    if (!result.ok) {
      errors.push(result.error);
      continue;
    }
    if (!result.skip) values[key] = result.value;
  }
  if (errors.length) throw new ApiError(400, errors[0], errors);
  if (Object.keys(values).length === 0) throw badRequest('No valid fields supplied');
  validateRefs(resource, values, schoolId);
  return values;
}

function portalFilter(key, resource, req, where, params) {
  const user = req.user;
  if (!isPortalUser(user)) return false;
  const ids = portalStudentIds(user);
  if (key === 'students') {
    where.push(ids.length ? `id IN (${ids.map(() => '?').join(',')})` : '1=0');
    params.push(...ids);
    return true;
  }
  if (key === 'announcements') {
    const audience = user.role_key === 'parent' ? 'parents' : 'students';
    where.push("(audience IN ('all', ?) OR (audience = 'class' AND class_id IN (SELECT class_id FROM students WHERE id IN (" + (ids.length ? ids.map(() => '?').join(',') : "''") + "))))");
    params.push(audience, ...ids);
    return true;
  }
  if (key === 'messages') {
    where.push('(sender_id = ? OR recipient_id = ?)');
    params.push(user.id, user.id);
    return true;
  }
  if (key === 'notifications') {
    where.push(
      ids.length
        ? `(user_id = ? OR student_id IN (${ids.map(() => '?').join(',')}))`
        : 'user_id = ?',
    );
    params.push(user.id, ...ids);
    return true;
  }
  if (resource.portalField === 'student_id') {
    where.push(ids.length ? `student_id IN (${ids.map(() => '?').join(',')})` : '1=0');
    params.push(...ids);
    return true;
  }
  return false;
}

function labelMap(table, ids, schoolId) {
  if (!ids.length) return new Map();
  const rows = all(
    `SELECT * FROM ${table} WHERE id IN (${ids.map(() => '?').join(',')}) AND school_id = ?`,
    [...ids, schoolId],
  );
  const resource = Object.values(RESOURCES).find((r) => r.table === table);
  const map = new Map();
  for (const row of rows) {
    map.set(row.id, resource ? displayLabel(resource, row) : row.name ?? row.id);
  }
  return map;
}

function enrich(resource, rows, schoolId) {
  const refCols = Object.entries(resource.columns).filter(([, d]) => d.type === 'ref');
  if (!refCols.length) return rows;
  const maps = {};
  for (const [key, def] of refCols) {
    const ids = [...new Set(rows.map((r) => r[key]).filter(Boolean))];
    maps[key] = labelMap(def.ref, ids, schoolId);
  }
  return rows.map((row) => {
    const extra = {};
    for (const [key, map] of Object.entries(maps)) extra[`${key}__label`] = map.get(row[key]) ?? null;
    return { ...row, ...extra };
  });
}

function buildQuery(key, resource, req, { forExport = false } = {}) {
  const schoolId = requireTenant(req);
  const where = ['school_id = ?'];
  const params = [schoolId];
  portalFilter(key, resource, req, where, params);

  const q = String(req.query.q ?? req.query.query ?? '').trim();
  if (q && resource.search?.length) {
    where.push(`(${resource.search.map((c) => `${c} LIKE ?`).join(' OR ')})`);
    for (const _ of resource.search) params.push(`%${q}%`);
  }
  for (const filter of resource.filters ?? []) {
    const raw = req.query[filter];
    if (raw === undefined || raw === '') continue;
    const def = resource.columns[filter];
    if (def?.type === 'boolean') {
      where.push(`${filter} = ?`);
      params.push(raw === 'true' || raw === '1' ? 1 : 0);
    } else {
      where.push(`${filter} = ?`);
      params.push(raw);
    }
  }
  const from = req.query.from;
  const to = req.query.to;
  const dateCol = req.query.date_field
    ? String(req.query.date_field)
    : Object.entries(resource.columns).find(([, d]) => d.type === 'date')?.[0];
  if (dateCol && resource.columns[dateCol] && (from || to)) {
    if (from) {
      where.push(`${dateCol} >= ?`);
      params.push(String(from).slice(0, 10));
    }
    if (to) {
      where.push(`${dateCol} <= ?`);
      params.push(String(to).slice(0, 10));
    }
  }

  const allowedSort = new Set(['created_at', 'updated_at', ...Object.keys(resource.columns)]);
  let orderBy = resource.orderBy ?? 'created_at DESC';
  const sort = req.query.sort ? String(req.query.sort) : null;
  if (sort && allowedSort.has(sort)) {
    const dir = String(req.query.dir ?? 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';
    orderBy = `${sort} ${dir}`;
  }

  const paging = forExport ? { page: 1, pageSize: 5000, offset: 0 } : parsePaging(req.query);
  const whereSql = where.join(' AND ');
  const total = Number(
    get(`SELECT COUNT(*) AS c FROM ${resource.table} WHERE ${whereSql}`, params)?.c ?? 0,
  );
  const rows = all(
    `SELECT * FROM ${resource.table} WHERE ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
    [...params, paging.pageSize, paging.offset],
  );
  return { rows: enrich(resource, rows, schoolId), total, paging, schoolId, whereSql, params };
}

/* ------------------------------------------------------------------- routes */

router.get('/:resource', (req, res, next) => {
  try {
    const key = req.params.resource;
    const resource = resolveResource(key);
    ensurePerm(req, resource.module, 'view');
    const { rows, total, paging } = buildQuery(key, resource, req);
    res.json({ data: rows, total, page: paging.page, pageSize: paging.pageSize });
  } catch (error) {
    next(error);
  }
});

router.get('/:resource/options', (req, res, next) => {
  try {
    const key = req.params.resource;
    const resource = resolveResource(key);
    ensurePerm(req, resource.module, 'view');
    const schoolId = requireTenant(req);
    const where = ['school_id = ?'];
    const params = [schoolId];
    portalFilter(key, resource, req, where, params);
    const q = String(req.query.q ?? req.query.query ?? '').trim();
    if (q && resource.search?.length) {
      where.push(`(${resource.search.map((c) => `${c} LIKE ?`).join(' OR ')})`);
      for (const _ of resource.search) params.push(`%${q}%`);
    }
    for (const filter of (req.query.filter_field ? [String(req.query.filter_field)] : [])) {
      if (resource.columns[filter] && req.query.filter_value !== undefined) {
        where.push(`${filter} = ?`);
        params.push(String(req.query.filter_value));
      }
    }
    const limit = Math.min(500, Number(req.query.limit ?? 200) || 200);
    const rows = all(
      `SELECT * FROM ${resource.table} WHERE ${where.join(' AND ')} ORDER BY ${resource.orderBy ?? 'created_at DESC'} LIMIT ?`,
      [...params, limit],
    );
    res.json({ data: rows.map((row) => ({ value: row.id, label: displayLabel(resource, row) })) });
  } catch (error) {
    next(error);
  }
});

router.get('/:resource/export', (req, res, next) => {
  try {
    const key = req.params.resource;
    const resource = resolveResource(key);
    ensurePerm(req, resource.module, 'export');
    const { rows } = buildQuery(key, resource, req, { forExport: true });
    const columns = [
      { key: 'id', label: 'ID' },
      ...Object.entries(resource.columns).map(([k, d]) => ({
        key: d.type === 'ref' ? `${k}__label` : k,
        label: d.label ?? k,
      })),
      { key: 'created_at', label: 'Created' },
    ];
    const csv = toCsv(rows, columns);
    audit(req, { action: 'export', module: resource.module, entity: resource.table, details: { rows: rows.length } });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${resource.table}-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(csv);
  } catch (error) {
    next(error);
  }
});

router.get('/:resource/:id', (req, res, next) => {
  try {
    const key = req.params.resource;
    const resource = resolveResource(key);
    ensurePerm(req, resource.module, 'view');
    const schoolId = requireTenant(req);
    const where = ['id = ?', 'school_id = ?'];
    const params = [req.params.id, schoolId];
    portalFilter(key, resource, req, where, params);
    const row = get(`SELECT * FROM ${resource.table} WHERE ${where.join(' AND ')}`, params);
    if (!row) throw notFound();
    res.json({ data: enrich(resource, [row], schoolId)[0] });
  } catch (error) {
    next(error);
  }
});

router.post('/:resource', (req, res, next) => {
  try {
    const key = req.params.resource;
    const resource = resolveResource(key);
    if (resource.readOnly) throw badRequest('This resource is read-only');
    ensurePerm(req, resource.module, 'create');
    if (isPortalUser(req.user)) throw new ApiError(403, 'Portal accounts cannot create records here');
    const schoolId = requireTenant(req);
    const base = validateResource(resource, req.body, { schoolId });
    const values = prepareCreate(key, base, { schoolId, user: req.user });
    for (const col of resource.autoUser ?? []) {
      if (values[col] === undefined) values[col] = req.user.id;
    }
    const id = uuid();
    const now = nowIso();
    const payload = { ...values, id, school_id: schoolId, created_at: now, updated_at: now };
    const cols = Object.keys(payload);
    const row = tx(() => {
      run(
        `INSERT INTO ${resource.table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
        cols.map((c) => payload[c]),
      );
      const created = get(`SELECT * FROM ${resource.table} WHERE id = ?`, [id]);
      afterCreate(key, created, { schoolId, user: req.user });
      return created;
    });
    audit(req, {
      action: 'create',
      module: resource.module,
      entity: resource.table,
      entityId: id,
      details: { label: displayLabel(resource, row) },
    });
    res.status(201).json({ data: enrich(resource, [row], schoolId)[0] });
  } catch (error) {
    next(mapDbError(error, req));
  }
});

router.patch('/:resource/:id', (req, res, next) => {
  try {
    const key = req.params.resource;
    const resource = resolveResource(key);
    if (resource.readOnly) throw badRequest('This resource is read-only');
    const schoolId = requireTenant(req);
    const existing = get(`SELECT * FROM ${resource.table} WHERE id = ? AND school_id = ?`, [req.params.id, schoolId]);
    if (!existing) throw notFound();
    const portalAllowed =
      isPortalUser(req.user) && PORTAL_READONLY.has(key) &&
      Object.keys(req.body ?? {}).every((k) => ['read_at', 'body', 'subject'].includes(k));
    if (isPortalUser(req.user) && !portalAllowed) {
      throw new ApiError(403, 'Portal accounts cannot edit records here');
    }
    ensurePerm(req, resource.module, 'edit');
    const validated = validateResource(resource, req.body, { partial: true, schoolId });
    const values = prepareUpdate(key, validated, existing, { schoolId, user: req.user });
    const cols = Object.keys(values);
    const row = tx(() => {
      run(
        `UPDATE ${resource.table} SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ? AND school_id = ?`,
        [...cols.map((c) => values[c]), nowIso(), req.params.id, schoolId],
      );
      const updated = get(`SELECT * FROM ${resource.table} WHERE id = ?`, [req.params.id]);
      afterUpdate(key, updated, existing, { schoolId, user: req.user });
      return updated;
    });
    audit(req, {
      action: 'update',
      module: resource.module,
      entity: resource.table,
      entityId: req.params.id,
      details: { fields: cols },
    });
    res.json({ data: enrich(resource, [row], schoolId)[0] });
  } catch (error) {
    next(mapDbError(error, req));
  }
});

router.delete('/:resource/:id', (req, res, next) => {
  try {
    const key = req.params.resource;
    const resource = resolveResource(key);
    if (resource.readOnly) throw badRequest('This resource is read-only');
    ensurePerm(req, resource.module, 'delete');
    if (isPortalUser(req.user)) throw new ApiError(403, 'Portal accounts cannot delete records');
    const schoolId = requireTenant(req);
    const existing = get(`SELECT * FROM ${resource.table} WHERE id = ? AND school_id = ?`, [req.params.id, schoolId]);
    if (!existing) throw notFound();
    prepareDelete(key, existing);
    tx(() => {
      run(`DELETE FROM ${resource.table} WHERE id = ? AND school_id = ?`, [req.params.id, schoolId]);
      afterDelete(key, existing, { schoolId, user: req.user });
    });
    audit(req, {
      action: 'delete',
      module: resource.module,
      entity: resource.table,
      entityId: req.params.id,
      details: { label: displayLabel(resource, existing) },
    });
    res.json({ ok: true });
  } catch (error) {
    next(mapDbError(error, req));
  }
});

/** Translates SQLite constraint failures into useful API errors. */
function mapDbError(error, req) {
  if (error instanceof ApiError) return error;
  const message = String(error?.message ?? '');
  if (message.includes('UNIQUE constraint failed')) {
    const raw = message.split(':')[1] ?? '';
    const columns = raw.split(',').map((c) => c.trim().split('.')[1]).filter(Boolean);
    const resource = RESOURCES[req.params.resource];
    const labels = columns
      .map((c) => resource?.columns?.[c]?.label ?? c)
      .filter(Boolean)
      .join(' + ');
    return conflict(`${labels || 'That value'} already exists`);
  }
  if (message.includes('FOREIGN KEY constraint failed')) {
    return conflict('This record is referenced by other records or links to a missing record');
  }
  return error;
}

export default router;
