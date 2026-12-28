#!/usr/bin/env python3
"""
Refonte Entretiens blancs :
  1. Anti-doublons SQLite : seed démo (1 EN_COURS + 1 TERMINEE) UNIQUEMENT si la table
     est vide — redémarrage du serveur sur la même base = toujours 2 seeds, jamais plus.
     Purge démo : supprime seeds + doublons « Beta Studio (demo) », conserve les vraies sessions.
  2. Carte gauche : pilules profils (actif plein sapin), bandeau sage localisé (aucun
     « hr: 3 · technical: 2 » brut), grille 2×2 (langue noms complets, niveau, type, nombre),
     cases courtes, boutons Démarrer (plein) / Revoir (contour).
  3. Carte droite : 3 stats réelles + mention SQLite.
  4. Bloc inférieur unifié : filtres Toutes/En cours/Terminées (N), lignes uniformes
     (métadonnées systématiques + score), actions Reprendre/Détails/Voir le bilan/Supprimer,
     limite 5 + « Afficher plus », bouton Purger les sessions démo.
Run: python3 tests/mock_redesign_test.py (exit 0 = tout passe)
"""
import json, os, subprocess, sys, tempfile, time, urllib.error, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "http://127.0.0.1:4015"
PASSED, FAILED = [], []
EMOJI = ["🇫", "🔍", "🎯", "⚠️", "🎤", "⚡", "💡", "🔊", "🎙", "✨", "⏹", "✦"]

def check(name, cond, extra=""):
    (PASSED if cond else FAILED).append(name)
    print(f"{'PASS' if cond else 'FAIL'}  {name}" + (f"  ({extra})" if extra and not cond else ""))

def call(method, path, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(BASE + path, data=data,
                                  headers={"Content-Type": "application/json"} if data else {}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        b = e.read(); return e.code, (json.loads(b) if b else {})

def start(tmp):
    env = {**os.environ, "PORT": "4015", "INTERVIEW_DATA_DIR": tmp, "GROQ_API_KEY": ""}
    p = subprocess.Popen(["node", "src/index.js"], cwd=os.path.join(ROOT, "backend"), env=env,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(40):
        try:
            c, _ = call("GET", "/api/health")
            if c == 200: return p
        except Exception: pass
        time.sleep(0.25)
    return p

def stop(p):
    p.terminate()
    try: p.wait(timeout=5)
    except Exception: p.kill()

QS = [{"id": "q1", "category": "hr", "question": "Parlez-moi de vous."}]

def main():
    tmp = tempfile.mkdtemp(prefix="mock-redesign-")

    # --- Démarrage 1 : base vide -> exactement 2 seeds démo ---
    b1 = start(tmp)
    try:
        c, lst = call("GET", "/api/interview/sessions")
        seeds = [s for s in lst.get("sessions", []) if str(s["id"]).startswith("demo-seed")]
        statuts = sorted(s.get("statut") for s in seeds)
        check("base vide: seed = 1 EN_COURS + 1 TERMINEE", len(seeds) == 2 and statuts == ["EN_COURS", "TERMINEE"], str(seeds)[:200])
        check("seed: poste Beta Studio (demo) identifiable", all("Beta Studio (demo)" in str(s.get("company") or "") or "Frontend Developer" in str(s.get("poste") or s.get("title") or "") for s in seeds))
    finally:
        stop(b1)

    # --- Démarrage 2 sur la même base : aucun doublon ---
    b2 = start(tmp)
    try:
        c, lst = call("GET", "/api/interview/sessions")
        seeds2 = [s for s in lst.get("sessions", []) if str(s["id"]).startswith("demo-seed")]
        check("redémarrage: toujours 2 seeds (zéro doublon)", len(seeds2) == 2 and len(lst.get("sessions", [])) == 2,
              f"seeds={len(seeds2)} total={len(lst.get('sessions', []))}")

        # Vraie session + 2 doublons démo créés via l'API (comme les anciens tests)
        c, real = call("POST", "/api/interview/sessions", {
            "questions": QS,
            "jobAnalysis": {"title": "Data Analyst", "company": "Acme Réel"},
            "config": {"langue": "fr", "niveau": "Confirmé", "typeEntretien": "Technique", "nbQuestions": 5}})
        real_id = real["id"]
        for _ in range(2):
            call("POST", "/api/interview/sessions", {
                "questions": QS,
                "jobAnalysis": {"title": "Frontend Developer", "company": "Beta Studio (demo)"}})
        c, lst = call("GET", "/api/interview/sessions")
        check("avant purge: vraie session + doublons présents", len(lst.get("sessions", [])) == 5,
              f"total={len(lst.get('sessions', []))}")

        # Purge démo
        c, r = call("POST", "/api/interview/sessions/purge-demo", {})
        check("purge: 4 sessions démo supprimées (2 seeds + 2 doublons)", c == 200 and r.get("deleted") == 4, str(r))
        c, lst = call("GET", "/api/interview/sessions")
        ids = [s["id"] for s in lst.get("sessions", [])]
        check("purge: vraie session conservée, démos parties", ids == [real_id], str(ids))
        c, r = call("POST", "/api/interview/sessions/purge-demo", {})
        check("purge: seconde purge = 0 (idempotent)", c == 200 and r.get("deleted") == 0, str(r))
    finally:
        stop(b2)

    # --- Source frontend ---
    def src(rel):
        with open(os.path.join(ROOT, rel), encoding="utf-8") as f: return f.read()
    mock = src("frontend/src/pages/MockInterviewsPage.jsx")
    css = src("frontend/src/styles/app.css")
    tr = src("frontend/src/i18n/translations.js")
    check("profils: pilules contour + actif plein sapin", "profile-pill" in mock and ".profile-pill.active{background:#1A4D3E" in css)
    check("bandeau sage localisé (plus de hr:/technical: bruts)", "sage-banner" in mock and 't("mock.analysisReady")' in mock
          and 't("cat.technical")' in mock and "byCategory.hr" not in mock.replace("byCategory.hr || 0", ""))
    check("grille 2x2 paramètres", "params-grid" in mock and "grid-template-columns:1fr 1fr" in css)
    check("langue: noms complets Français/English/Deutsch/العربية", all(x in mock for x in ['"Français"', '"English"', '"Deutsch"', '"العربية"']) and "— fr" not in mock and "FR —" not in mock)
    check("cases courtes (LLM / relances)", '"mock.useLlm": "Évaluation des réponses par l’IA (LLM)"' in tr and '"mock.dynamicLlm": "Relances dynamiques activées"' in tr)
    check("stats réelles + mention SQLite", 't("mock.persistedNote")' in mock and "Données persistées localement dans SQLite." in tr)
    check("bloc unifié: titre + filtres (N) + purge", 't("mock.sessionsTitle")' in mock and 't("mock.allTab")' in mock
          and 't("mock.inProgressTab")' in mock and 't("mock.finishedTab")' in mock and 't("mock.purgeDemo")' in mock and "handlePurgeDemo" in mock)
    check("lignes: métadonnées systématiques + score", "metaParts" in mock and 't("mock.scoreShort")' in mock and 't("mock.level")' in mock)
    check("actions: Reprendre/Détails/Voir le bilan/Supprimer", all(x in mock for x in ['t("mock.resume")', 't("mock.details")', 't("mock.viewBilan")', 't("mock.delete")']))
    check("limite 5 + Afficher plus", "PAGE_SIZE = 5" in mock and ".slice(0, PAGE_SIZE)" in mock and 't("mock.showMore")' in mock)
    check("anciennes sections séparées supprimées", "mock.continueTitle" not in mock and "mock.previousTitle" not in mock)
    check("zéro emoji (scan)", not any(e in mock or e in css for e in EMOJI))

    # i18n : nouvelles clés présentes dans les 4 langues
    out = subprocess.run(["node", "--input-type=module", "-e", """
import { translations } from '/Users/macbook/Desktop/Stage-Wond-co-MVP/Agent-IA-préparation/frontend/src/i18n/translations.js';
const keys = ['mock.analysisReady','mock.catProjectsShort','mock.persistedNote','mock.allTab','mock.inProgressTab','mock.finishedTab','mock.details','mock.showMore','mock.purgeDemo','mock.purgeConfirm','mock.purgeDone','mock.emptyAll','mock.scoreShort','mock.sessionsTitle'];
const res = {};
for (const l of ['fr','en','de','ar']) res[l] = keys.filter(k => translations[l][k]).length;
console.log(JSON.stringify(res));
"""], cwd=ROOT, capture_output=True, text=True, timeout=30)
    try:
        res = json.loads(out.stdout.strip().splitlines()[-1])
        check("i18n: 14 clés mock présentes × 4 langues", all(v == 14 for v in res.values()), json.dumps(res))
    except Exception as e:
        check("i18n: 14 clés mock présentes × 4 langues", False, f"{e} {out.stderr[:200]}")

    print(f"\n{len(PASSED)} passed, {len(FAILED)} failed")
    if FAILED: print("FAILED:", FAILED)
    return 0 if not FAILED else 1

if __name__ == "__main__":
    sys.exit(main())
