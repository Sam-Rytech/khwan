// SQLite via Node's built-in node:sqlite.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const path = process.env.DB_PATH ?? './data/khwan.db';
mkdirSync(dirname(path), { recursive: true });

export const db = new DatabaseSync(path);
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS orders (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    branch_id     TEXT NOT NULL,
    num           INTEGER NOT NULL,          -- per-branch counter → "#14"
    channel       TEXT NOT NULL,
    customer_ref  TEXT NOT NULL,             -- JSON: {chatId} | {bcId, chatId} | {phone}
    customer_name TEXT NOT NULL,
    items         TEXT NOT NULL,             -- JSON: {sku,name,qty,price}[]
    total_fiat    REAL NOT NULL,
    currency      TEXT NOT NULL,
    pay_mode      TEXT NOT NULL,
    pay_status    TEXT NOT NULL,
    status        TEXT NOT NULL,
    note          TEXT NOT NULL DEFAULT '',
    gram          TEXT,                      -- JSON (R2)
    staff_msg_id  INTEGER,                   -- staff group mirror (R1)
    created_at    INTEGER NOT NULL,
    ready_at      INTEGER NOT NULL DEFAULT 0,
    collected_at  INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS orders_queue ON orders (branch_id, status, created_at);
  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS devices (
    token      TEXT PRIMARY KEY,
    chat_id    INTEGER NOT NULL,
    branch_id  TEXT NOT NULL,
    label      TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
`);

export interface DeviceRow {
  token: string;
  chat_id: number;
  branch_id: string;
  label: string;
}

export const devices = {
  get(token: string): DeviceRow | undefined {
    return db.prepare('SELECT * FROM devices WHERE token = ?').get(token) as DeviceRow | undefined;
  },
  add(token: string, chatId: number, branchId: string, label: string) {
    db.prepare('INSERT INTO devices (token, chat_id, branch_id, label, created_at) VALUES (?, ?, ?, ?, ?)').run(
      token,
      chatId,
      branchId,
      label,
      Date.now(),
    );
  },
  removeByChat(chatId: number) {
    db.prepare('DELETE FROM devices WHERE chat_id = ?').run(chatId);
  },
  /** Has this Telegram user paired glasses (i.e. is staff)? */
  isStaff(userId: number): boolean {
    return !!db.prepare('SELECT 1 FROM devices WHERE chat_id = ? LIMIT 1').get(userId);
  },
};

export const settings = {
  get(key: string): string | undefined {
    return (db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined)?.value;
  },
  set(key: string, value: string) {
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
  },
};
