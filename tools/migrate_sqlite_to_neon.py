"""Copy your OLD local data (SQLite file + uploaded photos/logos) into the Neon database.

Run ONCE, on your computer, after the new database is set up:

    pip install -r requirements.txt
    set DATABASE_URL=postgresql://...        (Windows)   |   export DATABASE_URL=...   (Mac/Linux)
    python tools/migrate_sqlite_to_neon.py  path/to/old/instance

"path/to/old/instance" is the folder from your old project that contains studio_rd.db and uploads/.
It refuses to run if the Neon database already has users (so it can never overwrite anything).
"""
import mimetypes
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import db as dbmod  # noqa: E402

TABLES = [  # in dependency order
    ("users", ["id", "mobile", "owner_name", "password_hash", "welcome_text", "created_at"]),
    ("companies", ["id", "user_id", "name", "logo", "portfolio_url", "phone", "email", "instagram", "tagline", "sort"]),
    ("contacts", ["id", "user_id", "name", "mobile", "place", "email", "created_at", "updated_at"]),
    ("options", ["id", "user_id", "kind", "text"]),
    ("photos", ["id", "user_id", "filename", "created_at"]),
    ("quotes", ["id", "user_id", "seq", "number", "contact_id", "cust_name", "cust_mobile", "cust_place",
                "cust_email", "company_ids", "days", "subtotal", "discount_pct", "discount_amt", "final_amt",
                "valid_till", "inclusions", "terms", "photo_ids", "status", "followup_date", "followup_note",
                "booked_amt", "mbd", "lost_reason", "share_token", "created_at", "updated_at"]),
]


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    src_dir = Path(sys.argv[1])
    sqlite_file = src_dir / "studio_rd.db"
    if not sqlite_file.exists():
        sys.exit(f"Cannot find {sqlite_file}")
    dbmod.ensure_schema()
    dst = dbmod.DB()
    if dst.execute("SELECT COUNT(*) FROM users").fetchone()[0]:
        sys.exit("The Neon database already has users – nothing copied (to protect existing data).")
    src = sqlite3.connect(sqlite_file)
    src.row_factory = sqlite3.Row
    try:
        for table, cols in TABLES:
            rows = src.execute(f"SELECT {','.join(cols)} FROM {table}").fetchall()
            for r in rows:
                dst.execute(f"INSERT INTO {table}({','.join(cols)}) VALUES ({','.join('?' * len(cols))})", tuple(r))
            if rows:
                dst.execute(f"SELECT setval(pg_get_serial_sequence('{table}','id'), (SELECT MAX(id) FROM {table}))")
            print(f"  {table:10s} {len(rows)} rows")
        n = 0
        for kind, table, col in (("logos", "companies", "logo"), ("photos", "photos", "filename")):
            pairs = [(r[col], r["user_id"]) for r in
                     dst.execute(f"SELECT {col}, user_id FROM {table} WHERE {col} IS NOT NULL").fetchall()]
            for fname, uid in pairs:
                f = src_dir / "uploads" / kind / fname
                if not f.exists():
                    print(f"  ! missing file {f} (skipped)")
                    continue
                dst.execute("INSERT INTO media(kind,filename,user_id,content_type,data) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING",
                            (kind, fname, uid, mimetypes.guess_type(fname)[0] or "image/jpeg", f.read_bytes()))
                n += 1
        print(f"  media      {n} files")
        dst.commit()
    except Exception:
        dst.rollback()
        raise
    finally:
        dst.close()
        src.close()
    print("Done – your old data is now in Neon. Log in with your old mobile number and password.")


if __name__ == "__main__":
    main()
