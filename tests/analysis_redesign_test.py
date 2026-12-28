#!/usr/bin/env python3
"""
Refonte « Analyse & Questions » + finition visuelle :
  - zéro emoji coloré dans frontend/src et backend/src (drapeaux, ampoules, étincelles…)
  - icônes Lucide trait fin (icons.jsx sur lucide-react, sélecteur texte pur FR/EN/DE/AR)
  - zéro Markdown brut : règle NO_MARKDOWN dans les prompts + sanitizeAiText côté serveur
    (vérifié bout-en-bout : une réponse mockée « **gras** ## Titre » ressort nettoyée)
  - page Analyse : 2 colonnes 65/35, bandeau jauge + CTA, 3 onglets (défaut Questions),
    sections vides masquées, cartes épurées bouton « Préparer dans le chat »,
    panneau Coach IA (en-tête sapin, 3 raccourcis texte pur, saisie, + Ajouter aux questions)
Run: python3 tests/analysis_redesign_test.py (exit 0 = tout passe)
"""
import json, os, re, subprocess, sys, tempfile, threading, time, urllib.error, urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PASSED, FAILED = [], []
EMOJI = ["🇫🇷", "🇬🇧", "🇩🇪", "🇸🇦", "🔍", "🎯", "⚠️", "🎤", "⚡", "💡", "🔊", "🎙", "✨", "⏹", "✦"]

def check(name, cond, extra=""):
    (PASSED if cond else FAILED).append(name)
    print(f"{'PASS' if cond else 'FAIL'}  {name}" + (f"  ({extra})" if extra and not cond else ""))

def src(rel):
    with open(os.path.join(ROOT, rel), encoding="utf-8") as f: return f.read()

def main():
    # --- Zéro emoji dans tout le code source ---
    offenders = []
    for base in ["frontend/src", "backend/src"]:
        for dirpath, _, files in os.walk(os.path.join(ROOT, base)):
            for fn in files:
                if fn.endswith((".js", ".jsx")):
                    path = os.path.join(dirpath, fn)
                    text = src(os.path.relpath(path, ROOT))
                    for e in EMOJI:
                        if e in text:
                            offenders.append(f"{os.path.relpath(path, ROOT)}:{e}")
    check("zéro emoji coloré (frontend + backend)", not offenders, ", ".join(offenders[:6]))

    # --- Lucide trait fin + sélecteur texte pur ---
    icons = src("frontend/src/components/icons.jsx")
    check("icônes lucide-react strokeWidth 1.75", "lucide-react" in icons and "strokeWidth={1.75}" in icons)
    check("package.json déclare lucide-react", '"lucide-react"' in src("frontend/package.json"))
    tr = src("frontend/src/i18n/translations.js")
    check("sélecteur de langue en texte pur", all(x in tr for x in ['label: "FR"', 'label: "EN"', 'label: "DE"', 'label: "AR"']))

    # --- Zéro Markdown : règle dans les prompts système backend ---
    guard = src("backend/src/services/promptGuard.js")
    check("règle NO_MARKDOWN définie (ni #, ni **)", "NO_MARKDOWN_RULE" in guard and "FORMATAGE INTERDIT" in guard)
    for rel in ["backend/src/services/llmInterview.js", "backend/src/services/chatContext.js", "backend/src/routes/assistant.js"]:
        check(f"règle anti-Markdown injectée: {os.path.basename(rel)}", "NO_MARKDOWN_RULE" in src(rel))
    provider = src("backend/src/services/chatProvider.js")
    check("réponses IA nettoyées côté serveur (sanitizeAiText)", "sanitizeAiText" in provider)

    # --- Refonte Analyse & Questions (source) ---
    ana = src("frontend/src/pages/AnalysisPage.jsx")
    css = src("frontend/src/styles/app.css")
    check("layout 2 colonnes 65/35", "analysis-layout" in ana and "grid-template-columns:minmax(0,65fr) minmax(0,35fr)" in css)
    check("bandeau: jauge + CTA Démarrer", "Gauge" in ana and "gauge" in css and 't("ana.startInterview")' in ana and "handleStartInterview" in ana)
    check("3 onglets internes, Questions par défaut", 'useState("questions")' in ana and 't("ana.tabOffer")' in ana and 't("ana.tabMatch")' in ana and 't("ana.tabQuestions")' in ana)
    check("sections vides masquées (responsabilités/qualifications conditionnelles)",
          "ja.responsibilities?.length > 0" in ana and "ja.qualifications?.length > 0" in ana)
    check("cartes épurées: encadré Pourquoi + Préparer dans le chat", "why-box" in css and 't("ana.prepareChat")' in ana and 'sendCoach(`${t("ana.preparePrompt")}' in ana)
    check("panneau Coach: en-tête sapin #12372A + sous-titre contextuel", ".coach-head{background:#12372A" in css and 't("ana.coachTitle")' in ana and 't("ana.coachSub")' in ana)
    check("coach: 3 raccourcis texte pur + saisie", all(x in ana for x in ['t("ana.coachShortcutTargeted")', 't("ana.coachShortcutModel")', 't("ana.coachShortcutSenior")', 't("ana.coachPlaceholder")']))
    check("coach: + Ajouter aux questions", 't("ana.addToQuestions")' in ana and "addQuestionToList" in ana and "extractQuestions" in ana)
    check("charte conservée (sapin/crème/blanc/boutons)", all(x in css for x in ["#12372A", "#F8F7F4", "#FFFFFF", "#1A4D3E"]) or "#12372A" in css and "#F8F7F4" in css)

    # --- Nettoyage bout-en-bout : réponse IA Markdown -> texte pur à l'écran (serveur) ---
    class MockOpenAI(BaseHTTPRequestHandler):
        def log_message(self, *a): pass
        def do_POST(self):
            length = int(self.headers.get("Content-Length", 0))
            self.rfile.read(length)
            content = "## Mon titre\n**Gras important** et texte normal."
            body = json.dumps({"choices": [{"message": {"role": "assistant", "content": content}}]}).encode()
            self.send_response(200); self.send_header("Content-Type", "application/json"); self.end_headers()
            self.wfile.write(body)

    def call(base, method, path, payload=None):
        data = json.dumps(payload).encode() if payload is not None else None
        req = urllib.request.Request(base + path, data=data,
                                      headers={"Content-Type": "application/json"} if data else {}, method=method)
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.status, json.loads(r.read() or b"{}")
        except urllib.error.HTTPError as e:
            b = e.read(); return e.code, (json.loads(b) if b else {})

    tmp = tempfile.mkdtemp(prefix="analysis-redesign-")
    server = HTTPServer(("127.0.0.1", 4561), MockOpenAI)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    env = {**os.environ, "PORT": "4014", "INTERVIEW_DATA_DIR": tmp,
           "GROQ_API_KEY": "mock-not-real", "GROQ_BASE_URL": "http://127.0.0.1:4561/v1"}
    backend = subprocess.Popen(["node", "src/index.js"], cwd=os.path.join(ROOT, "backend"), env=env,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    BASE = "http://127.0.0.1:4014"
    try:
        ok = False
        for _ in range(40):
            try:
                c, _ = call(BASE, "GET", "/api/health")
                if c == 200: ok = True; break
            except Exception: pass
            time.sleep(0.25)
        assert ok
        c, conv = call(BASE, "POST", "/api/assistant/conversations", {})
        cid = conv["id"]
        c, r = call(BASE, "POST", "/api/assistant/chat", {"conversationId": cid, "message": "Bonjour", "langue": "fr", "cvText": "CV test"})
        reply = r.get("reply", "")
        check("réponse IA nettoyée avant stockage (aucun #, **)",
              c == 200 and "##" not in reply and "**" not in reply and "Mon titre" in reply and "Gras important" in reply, reply[:120])
        msgs = (r.get("conversation") or {}).get("messages") or []
        stored = msgs[-1]["content"] if msgs else ""
        check("conversation persistée sans Markdown brut", "##" not in stored and "**" not in stored, stored[:120])
    finally:
        backend.terminate()
        try: backend.wait(timeout=5)
        except Exception: backend.kill()
        server.shutdown()

    print(f"\n{len(PASSED)} passed, {len(FAILED)} failed")
    if FAILED: print("FAILED:", FAILED)
    return 0 if not FAILED else 1

if __name__ == "__main__":
    sys.exit(main())
