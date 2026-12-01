"""Postgres (Neon) access layer for Studio RD.

A very small wrapper around psycopg 3 that keeps the same style the app used with
SQLite:  db.execute("... ? ...", args)  ->  cursor with fetchone()/fetchall()/iteration,
rows readable as row["name"] *or* row[0].
"""
import os
from zoneinfo import ZoneInfo

import psycopg

APP_TZ = os.environ.get("APP_TZ", "Asia/Kolkata")
ZoneInfo(APP_TZ)  # fail early on a typo

# text timestamp "YYYY-MM-DD HH:MM:SS" in the studio's own time zone
NOW_SQL = f"to_char(now() AT TIME ZONE '{APP_TZ}', 'YYYY-MM-DD HH24:MI:SS')"


class Row(dict):
    """dict that also supports row[0] style access (like sqlite3.Row)."""
    __slots__ = ()

    def __getitem__(self, key):
        if isinstance(key, int):
            return list(self.values())[key]
        return super().__getitem__(key)


def _row_factory(cursor):
    cols = [c.name for c in (cursor.description or [])]

    def make(values):
        return Row(zip(cols, values))
    return make


def database_url():
    url = (os.environ.get("DATABASE_URL") or os.environ.get("POSTGRES_URL")
           or os.environ.get("DATABASE_URL_UNPOOLED") or "").strip()
    if not url:
        raise RuntimeError(
            "DATABASE_URL is not set. Add your Neon connection string as an environment "
            "variable named DATABASE_URL (see DEPLOY.md).")
    # psycopg understands postgresql:// ; some providers print postgres://
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    return url


def _translate(sql):
    sql = sql.replace("%", "%%").replace("?", "%s")
    return sql.replace("CURRENT_TIMESTAMP", NOW_SQL)


class DB:
    def __init__(self):
        self.conn = psycopg.connect(database_url(), row_factory=_row_factory,
                                    connect_timeout=15, prepare_threshold=None)

    def execute(self, sql, args=()):
        return self.conn.execute(_translate(sql), tuple(args))

    def insert(self, sql, args=()):
        """INSERT ... and return the new row id."""
        cur = self.execute(sql.rstrip().rstrip(";") + " RETURNING id", args)
        return cur.fetchone()["id"]

    def commit(self):
        self.conn.commit()

    def rollback(self):
        self.conn.rollback()

    def close(self):
        try:
            self.conn.close()
        except Exception:  # noqa: BLE001
            pass


# --------------------------------------------------------------------------- #
# Schema (created automatically on first start – safe to run many times)
# --------------------------------------------------------------------------- #
SCHEMA = """
CREATE TABLE IF NOT EXISTS users(
  id SERIAL PRIMARY KEY,
  mobile TEXT UNIQUE NOT NULL,
  owner_name TEXT,
  password_hash TEXT NOT NULL,
  welcome_text TEXT,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS companies(
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, logo TEXT, portfolio_url TEXT, phone TEXT, email TEXT,
  instagram TEXT, tagline TEXT, sort INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS contacts(
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, mobile TEXT NOT NULL, place TEXT NOT NULL, email TEXT,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP), updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  UNIQUE(user_id, mobile)
);
CREATE TABLE IF NOT EXISTS options(
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, text TEXT NOT NULL,
  UNIQUE(user_id, kind, text)
);
CREATE TABLE IF NOT EXISTS photos(
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filename TEXT NOT NULL, created_at TEXT DEFAULT (CURRENT_TIMESTAMP)
);
CREATE TABLE IF NOT EXISTS quotes(
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL, number TEXT NOT NULL,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  cust_name TEXT, cust_mobile TEXT, cust_place TEXT, cust_email TEXT,
  company_ids TEXT, days TEXT,
  subtotal DOUBLE PRECISION DEFAULT 0, discount_pct DOUBLE PRECISION DEFAULT 0,
  discount_amt DOUBLE PRECISION DEFAULT 0, final_amt DOUBLE PRECISION DEFAULT 0,
  valid_till TEXT,
  inclusions TEXT, terms TEXT, photo_ids TEXT,
  status TEXT DEFAULT 'quoted', followup_date TEXT, followup_note TEXT,
  booked_amt DOUBLE PRECISION, mbd DOUBLE PRECISION, lost_reason TEXT,
  share_token TEXT UNIQUE,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP), updated_at TEXT DEFAULT (CURRENT_TIMESTAMP)
);
CREATE INDEX IF NOT EXISTS idx_quotes_user ON quotes(user_id);
CREATE INDEX IF NOT EXISTS idx_contacts_user ON contacts(user_id);
-- uploaded logos / photos live here (Vercel has no permanent disk)
CREATE TABLE IF NOT EXISTS media(
  kind TEXT NOT NULL,
  filename TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  content_type TEXT NOT NULL,
  data BYTEA NOT NULL,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY(kind, filename)
);
"""

_schema_ready = False


def ensure_schema():
    """Create the tables if they do not exist yet. Runs once per server process."""
    global _schema_ready
    if _schema_ready:
        return
    db = DB()
    try:
        db.execute("SELECT pg_advisory_lock(727301)")      # two cold starts at once -> wait
        try:
            exists = db.execute("SELECT to_regclass('public.media') AS t").fetchone()["t"]
            if not exists:
                for stmt in [s.strip() for s in SCHEMA.split(";") if s.strip()]:
                    db.execute(stmt)
                db.commit()
        finally:
            db.execute("SELECT pg_advisory_unlock(727301)")
            db.commit()
    finally:
        db.close()
    _schema_ready = True
