"""End-to-end smoke test using Flask's test client against a real Postgres (DATABASE_URL)."""
import io, json, re, sys, os
sys.path.insert(0, os.environ.get("APP_DIR") or os.getcwd())
from PIL import Image
import app as A

c = A.app.test_client(); c.environ_base["wsgi.url_scheme"] = "https"
ok = lambda cond, msg: print(("PASS " if cond else "FAIL ") + msg) or (cond or sys.exit(1))

def csrf():
    for u in ("/settings", "/login"):
        h = c.get(u).data.decode()
        if 'name="csrf-token" content="' in h:
            return h.split('name="csrf-token" content="')[1].split('"')[0]

def img(w, h, color, fmt="JPEG"):
    b = io.BytesIO(); Image.effect_mandelbrot((w, h), (-2, -1.5, 1, 1.5), 40).convert("RGB").save(b, fmt) if color == "m" else Image.new("RGB", (w, h), color).save(b, fmt); b.seek(0); return b

r = c.get("/healthz"); ok(r.json["ok"], "healthz connected to Postgres")
r = c.get("/", follow_redirects=False); ok(r.status_code == 302, "index redirects to login")

t = csrf()
r = c.post("/signup", data={"_csrf": t, "company": "Test Studio & Co", "owner_name": "Tester", "mobile": "9876543210",
           "password": "secret1", "password2": "secret1", "logo": (img(300, 300, "gold", "PNG"), "logo.png")},
           content_type="multipart/form-data", follow_redirects=True)
ok(b"Welcome to Studio RD" in r.data, "signup works (with logo upload)")
r = c.get("/media/logos/nonexistent.png"); ok(r.status_code == 404, "unknown media -> 404")
with A.app.app_context():
    db = A.get_db()
    logo = db.execute("SELECT logo FROM companies").fetchone()["logo"]
    ok(db.execute("SELECT COUNT(*) FROM options").fetchone()[0] > 30, "default options seeded")
r = c.get(f"/media/logos/{logo}"); ok(r.status_code == 200 and r.mimetype == "image/png" and "immutable" in r.headers["Cache-Control"], "logo served from DB with cache header")

# photos
t = csrf()
r = c.post("/api/photos", data={"photos": (img(3000, 2000, "m"), "big.jpg")}, headers={"X-CSRF-Token": t}, content_type="multipart/form-data")
ok(r.json["ok"], "photo upload ok"); pid = r.json["photos"][0]["id"]; purl = r.json["photos"][0]["url"]
r = c.get(purl); ok(r.status_code == 200 and r.mimetype == "image/jpeg", "photo served"); 
im = Image.open(io.BytesIO(r.data)); ok(max(im.size) <= 2200, f"photo resized to {im.size}")
r = c.post("/api/photos", data={"photos": (io.BytesIO(b"not an image"), "x.jpg")}, headers={"X-CSRF-Token": t}, content_type="multipart/form-data")
ok(r.status_code == 400, "invalid image rejected")

# csrf protection
r = c.post("/contacts", data={"name": "x"}); ok(r.status_code == 400, "POST without CSRF blocked")

# contacts
r = c.post("/contacts", data={"_csrf": t, "name": "Anita Rao", "mobile": "9000011111", "place": "Pune"}, follow_redirects=True)
ok(b"Anita Rao" in r.data, "contact created")
r = c.get("/contacts?q=anita"); ok(b"Anita Rao" in r.data, "contact search (ILIKE) works")
r = c.get("/api/contact?mobile=9000011111"); ok(r.json["found"] and r.json["place"] == "Pune", "contact lookup api")

# quote
payload = {"companies": [1], "mobile": "9000011111", "name": "Anita Rao", "place": "Pune", "email": "anita@example.com",
  "days": [{"main_event": "Marriage", "date": "2027-02-14", "subs": [
        {"name": "Haldi", "rows": [{"service": "Candid Photography", "amount": "25,000", "note": ""}, {"service": "Cinematics", "amount": 40000, "note": "2 cameras"}]},
        {"name": "Wedding", "rows": [{"service": "Drone Videography", "amount": 15000, "note": ""}]}]},
       {"main_event": "Reception", "date": "2027-02-15", "subs": [{"name": "", "rows": [{"service": "Traditional Photography", "amount": 20000, "note": ""}]}]}],
  "discount_pct": 10, "valid_till": "2027-01-10", "inclusions": ["Online Gallery", "30 Page Album"],
  "terms": ["50% advance to block the date."], "photo_ids": [pid]}
r = c.post("/api/quotes", json=payload, headers={"X-CSRF-Token": t}); ok(r.json["ok"], f"quote saved {r.json}"); qid = r.json["id"]
with A.app.app_context():
    q = A.get_db().execute("SELECT * FROM quotes WHERE id=?", (qid,)).fetchone()
    ok(q["subtotal"] == 100000 and q["final_amt"] == 90000, f"totals correct ({q['subtotal']} -> {q['final_amt']})")
    ok(q["number"].startswith("QT-") and q["created_at"][:2] == "20", f"number {q['number']} created_at {q['created_at']}")
    token = q["share_token"]
r = c.get(f"/quotes/{qid}"); ok(r.status_code == 200 and b"Download PDF" in r.data, "quote view page")
ok(b"print=1" in r.data, "view page uses print flow (no server Chrome on this config)" if not A.SERVER_PDF else "view page ok (server pdf)")
r = c.get(f"/quotes/{qid}/render"); ok(r.status_code == 200 and b"Marriage" in r.data and b"tbPrint" in r.data, "render page with toolbar")
r = c.get(f"/quotes/{qid}/render?embed=1"); ok(b'id="tb"' not in r.data, "embed hides toolbar")
c2 = A.app.test_client(); c2.environ_base["wsgi.url_scheme"] = "https"
r = c2.get(f"/s/{token}"); ok(r.status_code == 200 and b"Anita Rao" in r.data, "public share link works without login")
r = c2.get(f"/quotes/{qid}"); ok(r.status_code == 302, "private view needs login")
r = c.get(f"/quotes/{qid}/pdf"); print("     /pdf ->", r.status_code, r.headers.get("Location") or r.mimetype)
r = c.get(f"/s/{token}.pdf"); print("     /s/token.pdf ->", r.status_code, r.headers.get("Location") or r.mimetype)

# edit/update
payload["discount_pct"] = 5
r = c.put(f"/api/quotes/{qid}", json=payload, headers={"X-CSRF-Token": t}); ok(r.json["ok"], "quote updated")
r = c.get(f"/quotes/{qid}/edit"); ok(r.status_code == 200, "edit page")
r = c.post(f"/quotes/{qid}/duplicate", headers={"X-CSRF-Token": t}); ok(r.status_code == 302, "duplicate")

# master
r = c.post(f"/api/quotes/{qid}/status", json={"status": "booked", "booked_amt": 80000, "mbd": 30000}, headers={"X-CSRF-Token": t}); ok(r.json["ok"], "mark booked")
r = c.post(f"/api/quotes/{qid}/status", json={"status": "followup"}, headers={"X-CSRF-Token": t}); ok(not r.json["ok"], "followup without date rejected")
r = c.get("/master"); ok(r.status_code == 200 and b"QT-" in r.data, "master page")
r = c.get("/master?status=booked&q=anita"); ok(r.status_code == 200, "master filters")
r = c.get("/master.csv"); ok(r.status_code == 200 and b"Anita Rao" in r.data and b"50000" in r.data, "csv export (outstanding 50000)")

# settings
for url, data in [("/settings/company", {"id": "1", "name": "Test Studio", "phone": "9876543210", "portfolio_url": "example.com"}),
                  ("/settings/welcome", {"welcome": "Welcome to {companies}\nLine two"}),
                  ("/settings/option", {"kind": "event", "text": "Mundan"}),
                  ("/settings/account", {"owner_name": "Tester 2", "old_password": "secret1", "new_password": "secret22"})]:
    r = c.post(url, data={"_csrf": t, **data}, follow_redirects=True); ok(r.status_code == 200, f"POST {url}")
r = c.get("/settings"); ok(b"Mundan" in r.data, "settings page lists new option")
r = c.post("/settings/company", data={"_csrf": t, "id": "1", "name": "Test Studio", "logo": (img(2000, 2000, "red", "PNG"), "new.png")}, content_type="multipart/form-data", follow_redirects=True)
with A.app.app_context():
    n = A.get_db().execute("SELECT COUNT(*) FROM media WHERE kind='logos'").fetchone()[0]
    ok(n == 1, "replacing logo removed the old one from media")

# logout / login with new password
r = c.post("/logout", data={"_csrf": t}); ok(r.status_code == 302, "logout")
t = csrf()
r = c.post("/login", data={"_csrf": t, "mobile": "9876543210", "password": "wrong"}); ok(b"incorrect" in r.data, "wrong password rejected")
r = c.post("/login", data={"_csrf": t, "mobile": "98765 43210", "password": "secret22"}); ok(r.status_code == 302, "login with new password")
t = csrf()
r = c.post(f"/api/photos/{pid}/delete", headers={"X-CSRF-Token": t}); ok(r.json["ok"], "photo delete")
r = c.get(purl); ok(r.status_code == 404, "deleted photo gone from media")
r = c.post(f"/quotes/{qid}/delete", data={"_csrf": t}); ok(r.status_code == 302, "quote delete")
r = c.get(f"/s/{token}"); ok(r.status_code == 404, "deleted quote's public link is dead")
print("\nALL OK")
