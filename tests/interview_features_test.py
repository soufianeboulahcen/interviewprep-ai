#!/usr/bin/env python3
"""
Nouvelles fonctionnalités (cahier des charges) contre un backend isolé
(port 4002, base SQLite temporaire, LLM désactivé) :
  - CV par saisie texte directe (/api/cv/text)
  - Configuration session : niveau / type / nombre de questions
  - Question passée (skip), arrêt anticipé (stop -> bilan partiel)
  - Bilan 3 blocs + export .md
  - Suppression en cascade (API + vérification physique SQLite)
Run: python3 tests/interview_features_test.py (exit 0 = tout passe)
"""
import json, os, sqlite3, subprocess, sys, tempfile, time, urllib.error, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "http://127.0.0.1:4002"
PASSED, FAILED = [], []

def check(name, cond, extra=""):
    (PASSED if cond else FAILED).append(name)
    print(f"{'PASS' if cond else 'FAIL'}  {name}" + (f"  ({extra})" if extra and not cond else ""))

def call(method, path, payload=None, raw=False):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(BASE + path, data=data,
                                  headers={"Content-Type": "application/json"} if data else {}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            body = r.read()
            return r.status, (body.decode("utf-8", "replace") if raw else json.loads(body or b"{}")), r.headers
    except urllib.error.HTTPError as e:
        b = e.read()
        return e.code, (b.decode("utf-8", "replace") if raw else (json.loads(b) if b else {})), e.headers

QS = [
    {"id": "q1", "category": "hr", "question": "Parlez-moi de vous et de votre parcours ?"},
    {"id": "q2", "category": "technical", "question": "Détaillez votre expérience React et TypeScript."},
    {"id": "q3", "category": "behavioral", "question": "Décrivez un projet difficile mené en équipe."},
]

def main():
    tmp = tempfile.mkdtemp(prefix="interviewprep-features-")
    env = {**os.environ, "PORT": "4002", "INTERVIEW_DATA_DIR": tmp, "GROQ_API_KEY": ""}
    backend = subprocess.Popen(["node", "src/index.js"], cwd=os.path.join(ROOT, "backend"), env=env,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(40):
            try:
                c, _, _ = call("GET", "/api/health"); 
                if c == 200: break
            except Exception: pass
            time.sleep(0.25)

        # --- CV texte direct ---
        long_cv = ("Camille Navarro Développeuse Frontend React TypeScript. " * 6)
        c, r, _ = call("POST", "/api/cv/text", {"text": long_cv})
        check("CV texte accepté", c == 200 and r.get("source") == "text" and r.get("wordCount", 0) > 10, str(r)[:160])
        c, r, _ = call("POST", "/api/cv/text", {"text": "trop court"})
        check("CV texte trop court -> 400", c == 400)

        # --- Création avec configuration ---
        c, r, _ = call("POST", "/api/cv/text", {"text": "x"})  # warm
        c, sess, _ = call("POST", "/api/interview/sessions", {
            "questions": QS,
            "config": {"niveau": "Senior", "typeEntretien": "Technique", "nbQuestions": 2,
                       "poste": "Développeur Frontend", "useLlm": False, "dynamicLlm": True},
        })
        check("session configurée créée", c == 201 and sess.get("niveau") == "Senior" and sess.get("typeEntretien") == "Technique", str(sess)[:200])
        check("nb de questions appliqué (2/3)", c == 201 and len(sess.get("questions", [])) == 2 and sess.get("nbQuestionsMax") == 2)
        check("statut EN_COURS", sess.get("statut") == "EN_COURS" and sess.get("status") == "in_progress")
        sid = sess["id"]
        c, _, _ = call("POST", "/api/interview/sessions", {"questions": QS, "config": {"niveau": "Expert"}})
        check("niveau invalide -> 400", c == 400)
        c, _, _ = call("POST", "/api/interview/sessions", {"questions": QS, "config": {"nbQuestions": 0}})
        check("nb questions invalide -> 400", c == 400)

        # --- Passer la question ---
        c, r, _ = call("POST", f"/api/interview/sessions/{sid}/skip", {"questionId": "q1"})
        check("question passée", c == 200 and "q1" in (r.get("skippedQuestions") or []) and r.get("nextQuestionId") == "q2", str(r.get("skippedQuestions")))
        c, _, _ = call("POST", f"/api/interview/sessions/{sid}/skip", {"questionId": "q1"})
        check("re-passage impossible -> 409 (plus de question suivante)", c in (400, 409))

        # --- Réponse puis arrêt anticipé ---
        c, r, _ = call("POST", f"/api/interview/sessions/{sid}/answers",
                       {"questionId": "q2", "answer": "Chez Studio Pixel, j'ai construit des interfaces React et TypeScript pendant 3 ans, avec des tests et des API REST, ce qui a amélioré la performance de 40 %."})
        check("réponse évaluée", c == 200 and len(r.get("answers", [])) == 1)
        c, r, _ = call("POST", f"/api/interview/sessions/{sid}/stop", {})
        check("arrêt anticipé -> terminée", c == 200 and r.get("status") == "completed")
        bilan = r.get("bilan") or {}
        check("bilan partiel 3 blocs", bilan.get("partiel") is True and isinstance(bilan.get("pointsForts"), list)
              and isinstance(bilan.get("axesAmelioration"), list) and isinstance(bilan.get("recommandations"), list) and bool(bilan.get("date")), str(bilan)[:200])

        c, r, _ = call("GET", f"/api/interview/sessions/{sid}/bilan")
        check("GET bilan persistant", c == 200 and r.get("bilan", {}).get("sessionId") == sid)
        c, r, _ = call("GET", f"/api/interview/sessions/{sid}/report")
        check("rapport JSON inclut le bilan", c == 200 and "bilan" in r and "configuration" in r)
        c, md, hdrs = call("GET", f"/api/interview/sessions/{sid}/report.md", raw=True)
        check("export .md", c == 200 and "markdown" in (hdrs.get("Content-Type") or "") and "## Points forts" in md
              and "## Axes à travailler" in md and "## Recommandations" in md and "Question passée" in md, md[:200])

        # --- Persistance SQLite vérifiée physiquement ---
        db = sqlite3.connect(os.path.join(tmp, "interviewprep.sqlite"))
        tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        check("tables SQLite présentes", {"sessions", "echanges", "bilans"} <= tables, str(tables))
        cols = {row[1] for row in db.execute("PRAGMA table_info(sessions)")}
        check("colonnes sessions du cahier", {"poste", "fiche_poste", "profil_resume", "niveau", "type_entretien",
              "nb_questions_max", "progression", "statut", "created_at"} <= cols, str(cols))
        cols = {row[1] for row in db.execute("PRAGMA table_info(echanges)")}
        check("colonnes echanges du cahier", {"session_id", "numero", "question", "reponse", "est_passee", "feedback", "score"} <= cols, str(cols))
        n = db.execute("SELECT COUNT(*) FROM echanges WHERE session_id=? AND est_passee=1", (sid,)).fetchone()[0]
        n2 = db.execute("SELECT COUNT(*) FROM echanges WHERE session_id=? AND score IS NOT NULL", (sid,)).fetchone()[0]
        check("SQLite: question passée + score enregistrés", n == 1 and n2 == 1, f"passee={n} scores={n2}")
        n3 = db.execute("SELECT COUNT(*) FROM bilans WHERE session_id=?", (sid,)).fetchone()[0]
        check("SQLite: bilan enregistré", n3 == 1)

        # --- Suppression cascade ---
        c, r, _ = call("DELETE", f"/api/interview/sessions/{sid}")
        check("DELETE session", c == 200 and r.get("deleted") is True)
        c, _, _ = call("GET", f"/api/interview/sessions/{sid}")
        check("session supprimée -> 404", c == 404)
        c, _, _ = call("GET", f"/api/interview/sessions/{sid}/bilan")
        check("bilan supprimé -> 404", c == 404)
        check("SQLite: cascade physique", db.execute("SELECT COUNT(*) FROM sessions WHERE id=?", (sid,)).fetchone()[0] == 0
              and db.execute("SELECT COUNT(*) FROM echanges WHERE session_id=?", (sid,)).fetchone()[0] == 0
              and db.execute("SELECT COUNT(*) FROM bilans WHERE session_id=?", (sid,)).fetchone()[0] == 0)
        c, _, _ = call("DELETE", f"/api/interview/sessions/{sid}")
        check("re-DELETE -> 404", c == 404)
        c, r, _ = call("GET", "/api/interview/sessions")
        check("historique sans la session supprimée", all(s["id"] != sid for s in r.get("sessions", [])))

        # --- Finition 1 : limite par défaut = 5 côté backend quand une config est envoyée ---
        qs8 = [{"id": f"q{i+1}", "category": "hr", "question": f"Question {i+1} ?"} for i in range(8)]
        c, r, _ = call("POST", "/api/interview/sessions", {"questions": qs8, "config": {}})
        check("backend: config sans nb -> défaut 5 questions", c == 201 and len(r.get("questions", [])) == 5 and r.get("nbQuestionsMax") == 5, str(r.get("questions"))[:120])
        c, r, _ = call("POST", "/api/interview/sessions", {"questions": qs8, "config": {"nbQuestions": 8}})
        check("backend: nb=8 explicite respecté", c == 201 and len(r.get("questions", [])) == 8)
        c, r, _ = call("POST", "/api/interview/sessions", {"questions": qs8})
        check("backend: sans config (API héritée) -> toutes les questions", c == 201 and len(r.get("questions", [])) == 8)

        # --- Finitions UI : vérifications source (placeholder, sélecteur, métadonnées, bilan, aucun bouton mort) ---
        def src(rel):
            with open(os.path.join(ROOT, rel), encoding="utf-8") as f: return f.read()
        layout = src("frontend/src/components/Layout.jsx")
        mock = src("frontend/src/pages/MockInterviewsPage.jsx")
        insights = src("frontend/src/pages/InsightsPage.jsx")
        results = src("frontend/src/pages/ResultsPage.jsx")
        interview = src("frontend/src/pages/InterviewPage.jsx")
        cvpage = src("frontend/src/pages/CvUploadPage.jsx")
        # Textes UI externalisés en i18n : les libellés FR vivent dans translations.js (bloc fr)
        tr = src("frontend/src/i18n/translations.js")
        fr_block = tr[tr.index("  fr: {"):tr.index("  en: {")]
        check("recherche: placeholder exact", '"common.searchPlaceholder": "Rechercher une session..."' in fr_block and "Rechercher sessions & questions" not in tr and "common.searchPlaceholder" in layout)
        check("recherche: diffusion temps réel vers la liste", "session-search" in layout and "session-search" in mock)
        check("sélecteur: 3/5/8, défaut 5, pas de 10", "useState(5)" in mock and "<option value={3}>" in mock and "<option value={5}>" in mock and "<option value={8}>" in mock and "value={10}" not in mock)
        check("carte session: Niveau/Type + badge statut doux", 't("mock.level")' in mock and 't("dash.statusDone")' in mock and '${completed ? "sage" : "amber"}' in mock.replace("s.status === \"completed\"", "completed"))
        check("Analyses: bilan structuré + export .md + suppression", all(x in insights for x in ['t("ins.bilanTitle")', 't("res.strengths")', 't("res.axes")', 't("res.recs")', 't("ins.exportMd")', 't("ins.deleteSession")']) and all(x in fr_block for x in ["Bilan structuré", "Points forts", "Axes à travailler", "Recommandations", "Exporter le bilan (.md)", "Supprimer la session"]))
        check("Progression: bilan structuré + export + suppression", all(x in results for x in ['t("res.strengths")', 't("res.axes")', 't("res.recs")', 't("res.header.export")', 't("res.header.delete")']) and all(x in fr_block for x in ["Points forts", "Axes à travailler", "Recommandations", "Exporter le bilan", "Supprimer la session"]))
        check("aucun bouton mort (micro retiré)", "mic-btn" not in interview)
        check("CV: PDF ou saisie texte directe", '"cv.tabText": "Saisie texte directe"' in fr_block and "submitCvText" in cvpage and 't("cv.tabText")' in cvpage)
    finally:
        backend.terminate()
        try: backend.wait(timeout=5)
        except Exception: backend.kill()
        db.close() if 'db' in dir() else None

    print(f"\n{len(PASSED)} passed, {len(FAILED)} failed")
    if FAILED: print("FAILED:", FAILED)
    return 0 if not FAILED else 1

if __name__ == "__main__":
    sys.exit(main())
