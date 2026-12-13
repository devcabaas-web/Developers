import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { migrations } from './schema.js';

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');

fs.mkdirSync(DATA_DIR, { recursive: true });
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
export const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(DATA_DIR, 'school-erp.db');

export const DATA_ROOT = DATA_DIR;

let handle = null;
export let driverName = 'unknown';

/**
 * Opens a real SQLite database file. Node >= 22.5 ships `node:sqlite`;
 * older runtimes fall back to the better-sqlite3 driver (dev/test only).
 * Both expose the same synchronous prepare/all/get/run surface.
 */
async function open() {
  if (handle) return handle;
  try {
    const { DatabaseSync } = await import('node:sqlite');
    handle = new DatabaseSync(DB_PATH);
    driverName = 'node:sqlite';
  } catch {
    try {
      const mod = await import('better-sqlite3');
      const Database = mod.default ?? mod;
      handle = new Database(DB_PATH);
      driverName = 'better-sqlite3';
    } catch {
      throw new Error(
        `No SQLite driver available on node ${process.versions.node}. ` +
          'Node 22.5+ ships the built-in node:sqlite driver the ERP uses; run the server with Node 22, 24 or 26 (see engines in package.json).',
      );
    }
  }
  handle.exec('PRAGMA journal_mode = WAL');
  handle.exec('PRAGMA foreign_keys = ON');
  handle.exec('PRAGMA busy_timeout = 5000');
  migrate();
  return handle;
}

function migrate() {
  handle.exec('CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT, applied_at TEXT)');
  const applied = new Set(
    handle.prepare('SELECT id FROM schema_migrations').all().map((r) => Number(r.id)),
  );
  for (const migration of migrations) {
    if (applied.has(migration.id)) continue;
    handle.exec('BEGIN');
    try {
      handle.exec(migration.sql);
      handle
        .prepare('INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)')
        .run(migration.id, migration.name, new Date().toISOString());
      handle.exec('COMMIT');
    } catch (error) {
      try {
        handle.exec('ROLLBACK');
      } catch {
        /* ignore */
      }
      throw error;
    }
  }
}

export async function initDb() {
  await open();
  return { driver: driverName, path: DB_PATH };
}

function normalize(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'number' || typeof value === 'string') return value;
  if (typeof value === 'bigint') return Number(value);
  return JSON.stringify(value);
}

function normalizeAll(params) {
  return params.map(normalize);
}

function db() {
  if (!handle) throw new Error('Database not initialised - call initDb() first');
  return handle;
}

export function all(sql, params = []) {
  const stmt = db().prepare(sql);
  return stmt.all(...normalizeAll(params));
}

export function get(sql, params = []) {
  const stmt = db().prepare(sql);
  const row = stmt.get(...normalizeAll(params));
  return row ?? null;
}

export function run(sql, params = []) {
  const stmt = db().prepare(sql);
  const result = stmt.run(...normalizeAll(params));
  return { changes: Number(result.changes ?? 0), lastInsertRowid: result.lastInsertRowid };
}

export function exec(sql) {
  db().exec(sql);
}

/** Runs `fn` inside a real database transaction with rollback on failure. */
export function tx(fn) {
  db().exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db().exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db().exec('ROLLBACK');
    } catch {
      /* ignore */
    }
    throw error;
  }
}

export function uuid() {
  return crypto.randomUUID();
}

export function nowIso() {
  return new Date().toISOString();
}

export function count(table, where = '1=1', params = []) {
  const row = get(`SELECT COUNT(*) AS c FROM ${table} WHERE ${where}`, params);
  return Number(row?.c ?? 0);
}

/** Column list of a table - used by the generic CRUD layer. */
const columnCache = new Map();
export function tableColumns(table) {
  if (columnCache.has(table)) return columnCache.get(table);
  const cols = all(`PRAGMA table_info(${table})`).map((c) => c.name);
  columnCache.set(table, cols);
  return cols;
}

export function tableExists(table) {
  return Boolean(get("SELECT name FROM sqlite_master WHERE type='table' AND name = ?", [table]));
}

/** Produces a consistent SQL dump used by the backup feature. */
export function dumpDatabase() {
  const tables = all(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  ).map((r) => r.name);
  const lines = ['PRAGMA foreign_keys = OFF;', 'BEGIN TRANSACTION;'];
  for (const table of tables) {
    const ddl = get("SELECT sql FROM sqlite_master WHERE type='table' AND name = ?", [table])?.sql;
    if (ddl) lines.push(`${ddl};`);
  }
  for (const table of tables) {
    const rows = all(`SELECT * FROM ${table}`);
    for (const row of rows) {
      const cols = Object.keys(row);
      const values = cols.map((c) => {
        const v = row[c];
        if (v === null || v === undefined) return 'NULL';
        if (typeof v === 'number') return String(v);
        return `'${String(v).replace(/'/g, "''")}'`;
      });
      lines.push(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${values.join(',')});`);
    }
  }
  lines.push('COMMIT;', 'PRAGMA foreign_keys = ON;');
  return lines.join('\n');
}

export default { initDb, all, get, run, exec, tx, uuid, nowIso, count, dumpDatabase };
