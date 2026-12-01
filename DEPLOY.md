# Putting Studio RD online – GitHub + Neon + Vercel

You need three free accounts: **GitHub** (stores the code), **Neon** (the PostgreSQL database)
and **Vercel** (runs the website). Total time: about 20 minutes.

> The order matters: GitHub → Neon → Vercel.

---

## Step 1 – Put the code on GitHub

1. Sign in at github.com → **New repository** → name it `studio-rd` → choose **Private** → *Create*.
   (Keep it private: it is your business tool.)
2. Unzip this project. Open a terminal **inside the `studio_rd` folder** and run:

   ```bash
   git init
   git add .
   git commit -m "Studio RD"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/studio-rd.git
   git push -u origin main
   ```
   (No Git? Install **GitHub Desktop**, choose *Add local repository* → the `studio_rd` folder → *Publish*.)
3. Check on github.com that you can see `app.py`, `vercel.json`, `public/`, `templates/`.
   You must **not** see a `.env` file – the `.gitignore` already blocks it.

## Step 2 – Create the database on Neon

1. Sign in at neon.tech → **Create project**. Name: `studio-rd`.
   **Region: AWS Asia Pacific (Singapore)** – closest to India, and it matches the region set in `vercel.json`.
2. On the project dashboard click **Connect**. Turn **Connection pooling ON** and copy the connection string.
   It looks like:
   `postgresql://neondb_owner:xxxx@ep-xxxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`
   Keep it – this is your `DATABASE_URL`. **Treat it like a password.**
3. You do **not** need to create tables. The app creates them automatically on the first visit.

## Step 3 – Create a secret key

Any long random text. Easiest: in a terminal run

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```
Copy the output – this is your `SECRET_KEY`. Do not change it later (it would log everyone out).

## Step 4 – Deploy on Vercel

1. Sign in at vercel.com **with GitHub** → **Add New… → Project** → *Import* `studio-rd`.
2. Framework Preset should show **Flask** (auto-detected). Leave Build/Output settings empty.
3. Open **Environment Variables** and add:

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | the Neon string from Step 2 |
   | `SECRET_KEY` | the text from Step 3 |
   | `APP_TZ` | `Asia/Kolkata` |

4. Click **Deploy**. After ~1 minute you get an address like `https://studio-rd.vercel.app`.

## Step 5 – First check

1. Open `https://YOUR-ADDRESS/healthz` → it must say `"database":"connected"`.
   If it says error, the message tells you what is wrong (usually a wrong `DATABASE_URL`).
2. Open the site → **Sign up** (company name, mobile, password). Add your logo and portfolio link in **Settings**.
3. **Close sign-up** so strangers cannot register: Vercel → Settings → Environment Variables → add
   `ALLOW_SIGNUP` = `0` → *Redeploy*.

## Step 6 – (Optional) bring your old data

Only if you used the old local version and want its quotes/contacts/photos:

```bash
pip install -r requirements.txt
# Windows:   set DATABASE_URL=postgresql://...your neon string...
# Mac/Linux: export DATABASE_URL="postgresql://...your neon string..."
python tools/migrate_sqlite_to_neon.py "C:\path\to\OLD-project\instance"
```
The folder you point to must contain `studio_rd.db` and `uploads/`. It copies everything and then
you log in with your **old** mobile number and password. It only works on an empty database.
(Do this *before* you sign up in Step 5, or use a fresh Neon database.)

## Step 7 – (Optional) your own domain and email

* Domain: Vercel → Settings → Domains → add `quotes.yourdomain.com`, follow the DNS hint, then add
  environment variable `BASE_URL=https://quotes.yourdomain.com` and redeploy.
* Email from the app: add `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER`, `SMTP_PASS`
  (a Gmail **App Password**), `SMTP_FROM`, then redeploy.

## Updating the website later

Change files → `git add . && git commit -m "change" && git push`. Vercel redeploys by itself.

---

## What changed compared with the old local version (and why)

| Before | Now | Reason |
|---|---|---|
| SQLite file | Neon PostgreSQL | Vercel has no permanent disk |
| Photos/logos in `instance/uploads` | Stored inside the database (`media` table), resized | same |
| `static/` folder | `public/static/` | Vercel serves static files from `public/` |
| Server makes PDF with Chrome | **Download PDF** opens the quote and your browser's print window → choose **Save as PDF** | Chrome cannot run in Vercel functions. The PDF is the same design, vector quality |
| WhatsApp sends the PDF file | WhatsApp message contains the **online link** to the quote (customer can view and download the PDF there) | no server-side PDF |
| Any size upload | Photos are shrunk in the browser first (Vercel limit: 4.5 MB per request) | Vercel limit |
| Server time | Time zone `Asia/Kolkata` | Vercel runs in UTC |

(Running on your own computer still works: `pip install -r requirements-local.txt`, put the same
variables in a `.env` file, run `python app.py`. With Playwright installed the PDF is made on the server like before.)

## Things to know

* **Vercel Hobby (free) is for non-commercial use only.** A photography business using this for quotes
  is commercial use, so plan to move to Vercel Pro when you go live for real customers.
* **Neon free** sleeps after inactivity; the first page after a quiet period can take ~1–2 seconds. Free storage is 0.5 GB
  (photos are ~1 MB each, so ~400 photos). Check Neon → *Backup/Restore* options for your plan; export the Master CSV regularly.
* Never commit or share `DATABASE_URL` / `SECRET_KEY`. If leaked: Neon → reset password, Vercel → update variable → redeploy.
* Troubleshooting: Vercel → your project → **Logs** shows every error. `/healthz` tests the database.
