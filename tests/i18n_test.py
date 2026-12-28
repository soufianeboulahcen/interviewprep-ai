#!/usr/bin/env python3
"""
Multilinguisme FR/EN/DE/AR :
  - parité complète des 4 dictionnaires de traduction (node)
  - colonne SQLite `langue` + migration douce d'une ancienne base sans la colonne
  - session avec langue stockée/renvoyée, langue invalide -> 400
  - export .md localisé (titres EN / DE / AR)
  - prompts LLM : règle de langue stricte [LANGUE CIBLE : Deutsch] (mock local)
  - vérifications source : sélecteur 🇫🇷🇬🇧🇩🇪🇸🇦, dir=rtl, langue synchronisée
Run: python3 tests/i18n_test.py (exit 0 = tout passe)
"""
import json, os, sqlite3, subprocess, sys, tempfile, threading, time, urllib.error, urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PASSED, FAILED = [], []
seen = {"systems": []}

def check(name, cond, extra=""):
    (PASSED if cond else FAILED).append(name)
    print(f"{'PASS' if cond else 'FAIL'}  {name}" + (f"  ({extra})" if extra and not cond else ""))

def call(base, method, path, payload=None, raw=False):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(base + path, data=data,
                                  headers={"Content-Type": "application/json"} if data else {}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            b = r.read()
            return r.status, (b.decode("utf-8", "replace") if raw else json.loads(b or b"{}"))
    except urllib.error.HTTPError as e:
        b = e.read()
        return e.code, (b.decode("utf-8", "replace") if raw else (json.loads(b) if b else {}))

QS = [{"id": "q1", "category": "technical", "question": "Décrivez un projet React."},
      {"id": "q2", "category": "hr", "question": "Parlez-moi de vous."}]
ANS = "J'ai construit des interfaces React et TypeScript en équipe, avec des tests, ce qui a amélioré la performance de 20 %."

class MockOpenAI(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        payload = json.loads(self.rfile.read(length) or b"{}")
        msgs = payload.get("messages", [])
        seen["systems"] = [m["content"] for m in msgs if m["role"] == "system"]
        system = seen["systems"][0] if seen["systems"] else ""
        if "Tu évalues" in system:
            content = json.dumps({"score": 70, "feedback": "Bon.", "points_forts": ["Clair"],
                                  "axes_amelioration": ["Exemple chiffré"], "recommandations": ["Illustrer"],
                                  "follow_up_question": None})
        else:
            content = json.dumps({"question": "Wie gehen Sie mit Konflikten um?", "category": "behavioral",
                                  "rationale": "Mock.", "isFollowUp": False})
        body = json.dumps({"choices": [{"message": {"role": "assistant", "content": content}}]}).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.end_headers()
        self.wfile.write(body)

def wait_health(base):
    for _ in range(40):
        try:
            c, _ = call(base, "GET", "/api/health")
            if c == 200: return True
        except Exception: pass
        time.sleep(0.25)
    return False

def start_backend(port, tmp, extra_env, db_path=None):
    env = {**os.environ, "PORT": str(port), "INTERVIEW_DATA_DIR": tmp, **extra_env}
    if db_path: env["SESSION_DB_PATH"] = db_path
    return subprocess.Popen(["node", "src/index.js"], cwd=os.path.join(ROOT, "backend"), env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

def stop(p):
    p.terminate()
    try: p.wait(timeout=5)
    except Exception: p.kill()

def main():
    BASE = "http://127.0.0.1:4007"

    # --- Parité des traductions (node) ---
    out = subprocess.run(["node", "-e", """
import('./frontend/src/i18n/translations.js').then(m => {
  const fr = Object.keys(m.translations.fr);
  const res = { fr: fr.length };
  for (const l of ['en','de','ar']) {
    const ks = Object.keys(m.translations[l]);
    res[l] = { n: ks.length, missing: fr.filter(k => !(k in m.translations[l])).length };
  }
  res.arbPlaceholder = m.translations.ar['common.searchPlaceholder'];
  console.log(JSON.stringify(res));
})"""], cwd=ROOT, capture_output=True, text=True, timeout=30)
    try:
        res = json.loads(out.stdout.strip().splitlines()[-1])
        check("traductions: parité FR/EN/DE/AR complète", res["en"]["missing"] == 0 and res["de"]["missing"] == 0
              and res["ar"]["missing"] == 0 and res["en"]["n"] == res["fr"] == res["de"]["n"] == res["ar"]["n"], json.dumps(res))
        check("traductions: placeholder arabe présent", "ابحث" in res.get("arbPlaceholder", ""))
    except Exception as e:
        check("traductions: parité FR/EN/DE/AR complète", False, f"{e} {out.stdout} {out.stderr[:200]}")

    # --- Backend déterministe isolé : langue persistée + exports localisés ---
    tmp = tempfile.mkdtemp(prefix="i18n-det-")
    backend = start_backend(4007, tmp, {"GROQ_API_KEY": ""})
    try:
        assert wait_health(BASE)
        for lang, titres in [("en", ["## Strengths", "## Areas to work on", "## Recommendations"]),
                             ("de", ["## Stärken", "## Zu bearbeitende Bereiche", "## Empfehlungen"]),
                             ("ar", ["## نقاط القوة", "## نقاط للعمل عليها", "## التوصيات"])]:
            c, sess = call(BASE, "POST", "/api/interview/sessions",
                           {"questions": QS, "config": {"langue": lang, "useLlm": False}})
            check(f"session langue={lang} stockée", c == 201 and sess.get("langue") == lang, str(sess.get("langue")))
            sid = sess["id"]
            call(BASE, "POST", f"/api/interview/sessions/{sid}/answers", {"questionId": "q1", "answer": ANS})
            call(BASE, "POST", f"/api/interview/sessions/{sid}/finish", {})
            c, md = call(BASE, "GET", f"/api/interview/sessions/{sid}/report.md", raw=True)
            check(f"export .md localisé ({lang})", c == 200 and all(t in md for t in titres) and "## Points forts" not in md, md[:200])
            c, lst = call(BASE, "GET", "/api/interview/sessions")
            got = [s for s in lst.get("sessions", []) if s["id"] == sid]
            check(f"historique expose langue={lang}", got and got[0].get("langue") == lang)
        c, _ = call(BASE, "POST", "/api/interview/sessions", {"questions": QS, "config": {"langue": "es"}})
        check("langue invalide -> 400", c == 400)
        c, sess = call(BASE, "POST", "/api/interview/sessions", {"questions": QS, "config": {}})
        check("langue par défaut fr (config sans langue)", c == 201 and sess.get("langue") == "fr")
        db = sqlite3.connect(os.path.join(tmp, "interviewprep.sqlite"))
        row = db.execute("SELECT langue FROM sessions ORDER BY created_at DESC LIMIT 1").fetchone()
        check("SQLite: colonne langue persistée", row is not None and row[0] == "fr", str(row))
        db.close()
    finally:
        stop(backend)

    # --- Migration douce : ancienne base SANS colonne langue ---
    tmp2 = tempfile.mkdtemp(prefix="i18n-mig-")
    dbpath = os.path.join(tmp2, "interviewprep.sqlite")
    con = sqlite3.connect(dbpath)
    con.executescript("""
CREATE TABLE sessions (id TEXT PRIMARY KEY, poste TEXT, fiche_poste TEXT, profil_resume TEXT,
  niveau TEXT, type_entretien TEXT, nb_questions_max INTEGER, progression INTEGER NOT NULL DEFAULT 0,
  statut TEXT NOT NULL DEFAULT 'EN_COURS', created_at TEXT NOT NULL, finished_at TEXT,
  questions_json TEXT NOT NULL DEFAULT '[]', job_analysis_json TEXT, matching_json TEXT,
  extra_json TEXT NOT NULL DEFAULT '{}');
INSERT INTO sessions (id, progression, statut, created_at, questions_json, extra_json)
VALUES ('legacy-1', 0, 'EN_COURS', '2026-01-01T00:00:00.000Z', '[{"id":"q1","category":"hr","question":"Legacy ?"}]', '{}');
""")
    con.commit(); con.close()
    BASE2 = "http://127.0.0.1:4008"
    backend2 = start_backend(4008, tmp2, {"GROQ_API_KEY": ""}, db_path=dbpath)
    try:
        assert wait_health(BASE2)
        c, lst = call(BASE2, "GET", "/api/interview/sessions")
        leg = [s for s in lst.get("sessions", []) if s["id"] == "legacy-1"]
        check("migration douce: ancienne session lue, langue=fr par défaut", c == 200 and leg and leg[0].get("langue") == "fr", str(lst)[:200])
        con = sqlite3.connect(dbpath)
        cols = {r[1] for r in con.execute("PRAGMA table_info(sessions)")}
        check("migration douce: colonne langue ajoutée", "langue" in cols, str(cols))
        con.close()
    finally:
        stop(backend2)

    # --- LLM : règle de langue stricte dans les prompts (mock) ---
    tmp3 = tempfile.mkdtemp(prefix="i18n-llm-")
    server = HTTPServer(("127.0.0.1", 4558), MockOpenAI)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    BASE3 = "http://127.0.0.1:4009"
    backend3 = start_backend(4009, tmp3, {"GROQ_API_KEY": "mock-not-real", "GROQ_BASE_URL": "http://127.0.0.1:4558/v1"})
    try:
        assert wait_health(BASE3)
        c, sess = call(BASE3, "POST", "/api/interview/sessions",
                       {"questions": QS, "config": {"langue": "de", "useLlm": True, "dynamicLlm": True, "cvText": "Lebenslauf React"}})
        sid = sess["id"]
        c, r = call(BASE3, "POST", f"/api/interview/sessions/{sid}/next-question", {"questionId": "q2", "langue": "de"})
        sys_seen = "\n".join(seen["systems"])
        check("LLM: règle [LANGUE CIBLE : Deutsch] dans le prompt question",
              "Tu dois impérativement" in sys_seen and "[LANGUE CIBLE : Deutsch]" in sys_seen, sys_seen[:200])
        c, r = call(BASE3, "POST", f"/api/interview/sessions/{sid}/answers", {"questionId": "q1", "answer": ANS})
        sys_seen = "\n".join(seen["systems"])
        check("LLM: règle de langue aussi pour le feedback",
              "[LANGUE CIBLE : Deutsch]" in sys_seen and (r.get("answers") or [{}])[0].get("evaluation", {}).get("source") == "llm", sys_seen[:160])
    finally:
        stop(backend3)
        server.shutdown()

    # --- Vérifications source frontend ---
    def src(rel):
        with open(os.path.join(ROOT, rel), encoding="utf-8") as f: return f.read()
    layout = src("frontend/src/components/Layout.jsx")
    mock = src("frontend/src/pages/MockInterviewsPage.jsx")
    ctx = src("frontend/src/i18n/LanguageContext.jsx")
    tr = src("frontend/src/i18n/translations.js")
    check("sélecteur: 4 options FR/EN/DE/AR texte pur (zéro emoji)", all(x in tr for x in ['label: "FR"', 'label: "EN"', 'label: "DE"', 'label: "AR"']) and "lang-select" in layout and not any(e in tr for e in ["🇫🇷", "🇬🇧", "🇩🇪", "🇸🇦"]))
    check("RTL: dir/lang dynamiques (ar)", 'dir={isRTL ? "rtl" : "ltr"}' in layout and 'document.documentElement.dir' in ctx and 'document.documentElement.lang' in ctx)
    check("langue entretien synchronisée au sélecteur global", "langue: lang" in mock and "setLang(e.target.value)" in mock and "mock.language" in mock)
    check("français par défaut", '"fr"' in ctx and "SUPPORTED_LANGS" in tr)

    print(f"\n{len(PASSED)} passed, {len(FAILED)} failed")
    if FAILED: print("FAILED:", FAILED)
    return 0 if not FAILED else 1

if __name__ == "__main__":
    sys.exit(main())
