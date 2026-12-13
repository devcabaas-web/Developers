import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { api, downloadFile } from '../api.js';
import { useSession } from '../App.jsx';
import { dateOnly, money, number, titleize, statusTone } from '../format.js';
import { Card, Loading, Empty, Alert, Modal, Badge } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

const MONEY_FIELD = /(amount|balance|fee|salary|price|cost|total|paid)/i;

function optionLabel(row) {
  if (!row) return '';
  return (
    row.name ??
    row.title ??
    row.full_name ??
    [row.first_name, row.last_name].filter(Boolean).join(' ') ??
    row.code ??
    row.admission_no ??
    row.staff_no ??
    row.label ??
    row.id
  );
}

function blankValues(def) {
  const values = {};
  for (const [key, column] of Object.entries(def.columns)) {
    values[key] = column.default ?? (column.type === 'boolean' ? false : '');
  }
  return values;
}

export default function ResourcePage() {
  const { resource } = useParams();
  const [params, setParams] = useSearchParams();
  const { session, t, can, notify } = useSession();
  const def = session.resources?.[resource];

  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [search, setSearch] = useState(params.get('q') || '');
  const [filters, setFilters] = useState({});
  const [sort, setSort] = useState({ field: null, dir: 'asc' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [values, setValues] = useState({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [viewing, setViewing] = useState(null);

  const canCreate = can(def?.module, 'create');
  const canEdit = can(def?.module, 'edit');
  const canDelete = can(def?.module, 'delete');
  const canExport = can(def?.module, 'export');

  const load = useCallback(
    async (nextPage = page) => {
      if (!def) return;
      setLoading(true);
      setError('');
      try {
        const query = { page: nextPage, page_size: pageSize };
        if (search.trim()) query.q = search.trim();
        for (const [key, value] of Object.entries(filters)) if (value) query[key] = value;
        if (sort.field) {
          query.sort = sort.field;
          query.dir = sort.dir;
        }
        const payload = await api.get(`/${resource}`, query);
        setRows(payload.data || []);
        setTotal(Number(payload.total) || 0);
        setPage(Number(payload.page) || nextPage);
      } catch (failure) {
        setError(failure.message);
        setRows([]);
      } finally {
        setLoading(false);
      }
    },
    [resource, def, search, filters, sort, pageSize, page],
  );

  useEffect(() => {
    setSearch(params.get('q') || '');
    setFilters({});
    setPage(1);
  }, [resource, params]);

  useEffect(() => {
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resource, filters, sort]);

  useEffect(() => {
    if (!def) return;
    if (params.get('new') === '1' && canCreate) {
      openCreate();
      const next = new URLSearchParams(params);
      next.delete('new');
      setParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [def, params]);

  const columns = useMemo(() => (def ? Object.entries(def.columns) : []), [def]);
  const filterColumns = useMemo(() => (def?.filters || []).map((key) => [key, def.columns[key]]).filter(([, column]) => column), [def]);

  if (!def) {
    return <Alert>This module is not available for your role.</Alert>;
  }

  const openCreate = () => {
    setEditing({ id: null });
    setValues(blankValues(def));
    setFormError('');
  };

  const openEdit = (row) => {
    const next = {};
    for (const [key, column] of columns) {
      const value = row[key];
      next[key] = value === null || value === undefined ? (column.type === 'boolean' ? false : '') : value;
    }
    setEditing(row);
    setValues(next);
    setFormError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    const payload = {};
    for (const [key, column] of columns) {
      const raw = values[key];
      if (column.required && (raw === '' || raw === null || raw === undefined)) {
        setFormError(`${column.label} ${t('form.required')}`);
        return;
      }
      if (raw === '' || raw === null || raw === undefined) continue;
      payload[key] = column.type === 'number' ? Number(raw) : column.type === 'boolean' ? Boolean(raw) : raw;
    }
    setSaving(true);
    try {
      if (editing?.id) await api.put(`/${resource}/${editing.id}`, payload);
      else await api.post(`/${resource}`, payload);
      notify(t('action.save'));
      setEditing(null);
      await load(editing?.id ? page : 1);
    } catch (failure) {
      setFormError(failure.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row) => {
    if (!window.confirm(`${t('action.delete')} ${def.singular || def.label}?`)) return;
    try {
      await api.delete(`/${resource}/${row.id}`);
      notify(t('action.delete'));
      await load(page);
    } catch (failure) {
      notify(failure.message, 'error');
    }
  };

  const exportCsv = async () => {
    try {
      const query = {};
      if (search.trim()) query.q = search.trim();
      for (const [key, value] of Object.entries(filters)) if (value) query[key] = value;
      await downloadFile(`/${resource}/export`, `${resource}.csv`, query);
    } catch (failure) {
      notify(failure.message, 'error');
    }
  };

  const pages = Math.max(1, Math.ceil(total / pageSize));

  const renderCell = (row, key, column) => {
    const value = row[key];
    if (value === null || value === undefined || value === '') return '—';
    if (column.type === 'ref') return row[`${key}__label`] ?? value;
    if (column.type === 'boolean') return value ? t('common.yes') : t('common.no');
    if (column.type === 'date') return dateOnly(value);
    if (column.type === 'number' && MONEY_FIELD.test(key)) return money(value, session.school?.currency);
    if (column.type === 'enum') return <Badge tone={statusTone(value)}>{titleize(value)}</Badge>;
    if (column.type === 'text') return String(value).slice(0, 80);
    return String(value);
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{def.label}</h1>
          <div className="muted">
            {number(total)} {t('table.rows')} · {def.singular || titleize(resource)}
          </div>
        </div>
        <div className="row wrap">
          {canExport && (
            <button type="button" className="btn btn-ghost" onClick={exportCsv}>
              <Icon name="download" size={15} /> {t('action.export')}
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => load(page)}>
            <Icon name="refresh" size={15} /> {t('action.refresh')}
          </button>
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Icon name="plus" size={15} /> {t('action.new')}
            </button>
          )}
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      <Card
        title={`${def.label} ${t('common.all').toLowerCase()}`}
        actions={
          <form
            className="row wrap"
            onSubmit={(event) => {
              event.preventDefault();
              load(1);
            }}
          >
            <input
              type="search"
              placeholder={`${t('action.search')}…`}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              style={{ minWidth: 200 }}
            />
            {filterColumns.map(([key, column]) => {
              const refRows = column.type === 'ref' ? session.lookups?.[column.ref] || [] : null;
              const choices = column.options || [];
              return (
                <select
                  key={key}
                  value={filters[key] || ''}
                  onChange={(event) => setFilters((current) => ({ ...current, [key]: event.target.value }))}
                  aria-label={column.label}
                  style={{ width: 'auto' }}
                >
                  <option value="">{column.label}</option>
                  {refRows
                    ? refRows.map((row) => (
                        <option key={row.id} value={row.id}>
                          {optionLabel(row)}
                        </option>
                      ))
                    : choices.map((choice) => (
                        <option key={String(choice)} value={String(choice)}>
                          {titleize(choice)}
                        </option>
                      ))}
                </select>
              );
            })}
            <button className="btn btn-ghost btn-sm" type="submit">
              <Icon name="search" size={14} /> {t('action.search')}
            </button>
          </form>
        }
      >
        {loading ? (
          <Loading label={t('common.loading')} />
        ) : rows.length === 0 ? (
          <Empty text={t('table.empty')} />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {columns.map(([key, column]) => (
                    <th
                      key={key}
                      className="sortable"
                      onClick={() =>
                        setSort((current) => ({
                          field: key,
                          dir: current.field === key && current.dir === 'asc' ? 'desc' : 'asc',
                        }))
                      }
                    >
                      {column.label}
                      {sort.field === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                    </th>
                  ))}
                  <th>{t('table.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    {columns.map(([key, column], index) => (
                      <td key={key} className={index === 0 ? 'cell-strong' : undefined}>
                        {renderCell(row, key, column)}
                      </td>
                    ))}
                    <td>
                      <div className="cell-actions">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setViewing(row)}>
                          {t('action.view')}
                        </button>
                        {canEdit && (
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(row)}>
                            {t('action.edit')}
                          </button>
                        )}
                        {canDelete && (
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => remove(row)}>
                            {t('action.delete')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="table-footer">
          <span className="muted small">
            {t('table.page')} {page} {t('table.of')} {pages} · {number(total)} {t('table.rows')}
          </span>
          <div className="row">
            <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => load(page - 1)}>
              ‹
            </button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={page >= pages} onClick={() => load(page + 1)}>
              ›
            </button>
          </div>
        </div>
      </Card>

      <Modal
        open={Boolean(editing)}
        title={`${editing?.id ? t('action.edit') : t('action.new')} ${def.singular || def.label}`}
        onClose={() => setEditing(null)}
        wide
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>
              {t('action.cancel')}
            </button>
            <button type="submit" form="resource-form" className="btn btn-primary" disabled={saving}>
              {saving ? t('action.saving') : t('action.save')}
            </button>
          </>
        }
      >
        <form id="resource-form" className="form-grid" onSubmit={submit}>
          {formError && (
            <div className="full">
              <div className="alert error">{formError}</div>
            </div>
          )}
          {columns.map(([key, column]) => {
            const id = `field-${key}`;
            const refRows = column.type === 'ref' ? session.lookups?.[column.ref] || [] : null;
            return (
              <div className={`field ${column.type === 'text' ? 'full' : ''}`} key={key}>
                <label htmlFor={id}>
                  {column.label}
                  {column.required && <span className="error-text"> *</span>}
                </label>
                {column.type === 'text' ? (
                  <textarea id={id} rows={3} value={values[key] ?? ''} onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))} />
                ) : column.type === 'boolean' ? (
                  <input
                    id={id}
                    type="checkbox"
                    checked={Boolean(values[key])}
                    onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.checked }))}
                  />
                ) : column.type === 'enum' ? (
                  <select id={id} value={values[key] ?? ''} onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))}>
                    <option value="">—</option>
                    {(column.options || []).map((choice) => (
                      <option key={String(choice)} value={String(choice)}>
                        {titleize(choice)}
                      </option>
                    ))}
                  </select>
                ) : refRows ? (
                  <select id={id} value={values[key] ?? ''} onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))}>
                    <option value="">—</option>
                    {refRows.map((row) => (
                      <option key={row.id} value={row.id}>
                        {optionLabel(row)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={id}
                    type={column.type === 'number' ? 'number' : column.type === 'date' ? 'date' : column.type === 'email' ? 'email' : 'text'}
                    step={column.type === 'number' ? 'any' : undefined}
                    value={values[key] ?? ''}
                    onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))}
                  />
                )}
                {column.hint && <div className="hint">{column.hint}</div>}
              </div>
            );
          })}
        </form>
      </Modal>

      <Modal open={Boolean(viewing)} title={`${def.singular || def.label} ${t('action.view')}`} onClose={() => setViewing(null)} wide>
        {viewing && (
          <div className="table-wrap">
            <table>
              <tbody>
                {columns.map(([key, column]) => (
                  <tr key={key}>
                    <th style={{ width: '38%' }}>{column.label}</th>
                    <td>{renderCell(viewing, key, column)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
}
