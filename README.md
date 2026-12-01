# Studio RD – Quotation System

Flask + PostgreSQL (Neon) app for photography studios, ready to deploy on Vercel.

**To put it online, follow [DEPLOY.md](DEPLOY.md)** (GitHub → Neon → Vercel).

## Run on your computer
1. Python 3.12+ and a Postgres database (a free Neon one is fine).
2. `pip install -r requirements-local.txt`
3. Copy `.env.example` to `.env`, fill `DATABASE_URL` and `SECRET_KEY`.
4. `python app.py` → http://127.0.0.1:5000 → **Sign up**.
   (Optional PDF engine on your computer: `playwright install chromium`.)

## How to use
1. **Settings** → companies, logos, portfolio links, phone/email.
2. **Contacts** → customers (name, mobile, place are mandatory).
3. **Quotation** → pick company → customer mobile (auto-fill) → events/dates → services + amounts →
   **＋ Add next day** → discount → inclusions / T&C → photos → **Save**.
4. The designed quote opens: **Download PDF**, **WhatsApp**, **Email**.
5. **Master** → Call-back date / Booked (final amount, MBD, outstanding) / Lost (reason). CSV export included.

## Project layout
`app.py` routes & logic · `db.py` Postgres layer + schema · `templates/` pages · `public/static/` css/js/fonts/emoji ·
`vercel.json` Vercel settings · `tools/` migration + smoke-test scripts.
