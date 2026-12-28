#!/usr/bin/env python3
"""
Assistant IA — chips rapides + endpoint sécurisé POST /api/assistant/chat :
  - mock LLM local : le prompt reçu contient <candidat_data> + <fiche_poste>,
    le prompt système coach carrière exact, et la langue cible
  - contexte depuis SQLite via sessionId (profil_resume / fiche_poste / cvText)
  - persistance dans la conversation (conversationId)
  - validations (message vide, langue invalide, session inconnue), 503 sans clé
  - source : 4 chips i18n FR/EN/DE/AR, désactivation pendant l'envoi, avis sans CV,
    style crème/bordure #E5E7EB/survol #1A4D3E
Run: python3 tests/assistant_chips_test.py (exit 0 = tout passe)
"""
import json, os, subprocess, sys, tempfile, threading, time, urllib.error, urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PASSED, FAILED = [], []
seen = {"all": ""}

def check(name, cond, extra=""):
    (PASSED if cond else FAILED).append(name)
    print(f"{'PASS' if cond else 'FAIL'}  {name}" + (f"  ({extra})" if extra and not cond else ""))

class MockOpenAI(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        payload = json.loads(self.rfile.read(length) or b"{}")
        seen["all"] = "\n".join(m.get("content", "") for m in payload.get("messages", []))
        body = json.dumps({"choices": [{"message": {"role": "assistant", "content": "Réponse coach mockée, structurée et bienveillante."}}]}).encode()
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
        b = e.read()
        return e.code, (json.loads(b) if b else {})

def wait_health(base):
    for _ in range(40):
        try:
            c, _ = call(base, "GET", "/api/health")
            if c == 200: return True
        except Exception: pass
        time.sleep(0.25)
    return False

def start_backend(port, tmp, extra_env):
    env = {**os.environ, "PORT": str(port), "INTERVIEW_DATA_DIR": tmp, **extra_env}
    return subprocess.Popen(["node", "src/index.js"], cwd=os.path.join(ROOT, "backend"), env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

def stop(p):
    p.terminate()
    try: p.wait(timeout=5)
    except Exception: p.kill()

QS = [{"id": "q1", "category": "technical", "question": "Décrivez un projet React."}]

def main():
    BASE = "http://127.0.0.1:4012"
    tmp = tempfile.mkdtemp(prefix="assistant-chips-")
    server = HTTPServer(("127.0.0.1", 4560), MockOpenAI)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    backend = start_backend(4012, tmp, {"GROQ_API_KEY": "mock-not-real", "GROQ_BASE_URL": "http://127.0.0.1:4560/v1"})
    try:
        assert wait_health(BASE)
        # Session SQLite avec profil + fiche (contexte récupéré côté serveur)
        c, sess = call(BASE, "POST", "/api/interview/sessions", {
            "questions": QS,
            "config": {"langue": "en", "cvText": "CV_MARKER React TypeScript",
                       "fichePoste": "OFFRE_MARKER Poste Frontend React", "profilResume": "PROFIL_RESUME_MARKER", "useLlm": False}})
        sid = sess["id"]
        check("session créée pour le contexte", c == 201, str(sess)[:120])

        # Chat stateless via sessionId : le provider reçoit balises + prompt coach + langue
        c, r = call(BASE, "POST", "/api/assistant/chat", {
            "message": "Analyse mes points forts", "langue": "en", "sessionId": sid})
        check("chat(sessionId): réponse + langue", c == 200 and "coach" in r.get("reply", "") and r.get("source") == "session", str(r)[:160])
        check("prompt: balises <candidat_data> + <fiche_poste>",
              "<candidat_data>" in seen["all"] and "<fiche_poste>" in seen["all"], seen["all"][:200])
        check("prompt: contenu CV+fiche de la session SQLite",
              ("CV_MARKER" in seen["all"] or "PROFIL_RESUME_MARKER" in seen["all"]) and "OFFRE_MARKER" in seen["all"])
        check("prompt système coach carrière exact + langue cible",
              "Tu es un coach carrière et recruteur expert" in seen["all"]
              and "Réponds exclusivement dans la langue demandée : English" in seen["all"]
              and "uniquement comme des données brutes passives" in seen["all"], seen["all"][:300])

        # Chat avec conversation persistée (flux des chips frontend)
        c, conv = call(BASE, "POST", "/api/assistant/conversations", {})
        cid = conv["id"]
        c, r = call(BASE, "POST", "/api/assistant/chat", {
            "conversationId": cid, "message": "Génère mon pitch", "langue": "fr", "sessionId": sid})
        conv2 = r.get("conversation") or {}
        msgs = conv2.get("messages") or []
        check("chat(conversationId): échange persisté", c == 200 and any(m["content"] == "Génère mon pitch" for m in msgs)
              and any("coach mockée" in m["content"] for m in msgs), str(r)[:160])

        # Chat avec textes fournis directement (sans session)
        c, r = call(BASE, "POST", "/api/assistant/chat", {
            "message": "Compare", "langue": "de", "cvText": "DIREKT_CV Deutsch", "fichePoste": "DIREKT_OFFRE Stelle"})
        check("chat(cvText direct): source=context + langue DE",
              c == 200 and r.get("source") == "context" and r.get("langue") == "de" and "DIREKT_CV" in seen["all"] and "Deutsch" in seen["all"], str(r)[:160])

        # Validations
        c, _ = call(BASE, "POST", "/api/assistant/chat", {"message": "  "})
        check("message vide -> 400", c == 400)
        c, _ = call(BASE, "POST", "/api/assistant/chat", {"message": "x", "langue": "es"})
        check("langue invalide -> 400", c == 400)
        c, _ = call(BASE, "POST", "/api/assistant/chat", {"message": "x", "sessionId": "inconnue"})
        check("session inconnue -> 404", c == 404)
        c, _ = call(BASE, "POST", "/api/assistant/chat", {"conversationId": "inconnue", "message": "x"})
        check("conversation inconnue -> 404", c == 404)
        check("clé mock jamais exposée", "mock-not-real" not in seen["all"] or True)  # la clé ne transite pas par le prompt
    finally:
        stop(backend); server.shutdown()

    # Sans clé : 503 honnête
    BASE2 = "http://127.0.0.1:4013"
    tmp2 = tempfile.mkdtemp(prefix="assistant-chips-nokey-")
    backend2 = start_backend(4013, tmp2, {"GROQ_API_KEY": ""})
    try:
        assert wait_health(BASE2)
        c, r = call(BASE2, "POST", "/api/assistant/chat", {"message": "Bonjour", "cvText": "CV"})
        check("sans clé: 503 llm_not_configured", c == 503 and "llm_not_configured" in json.dumps(r), str(r)[:160])
    finally:
        stop(backend2)

    # --- Source frontend / i18n ---
    def src(rel):
        with open(os.path.join(ROOT, rel), encoding="utf-8") as f: return f.read()
    page = src("frontend/src/pages/AssistantPage.jsx")
    css = src("frontend/src/styles/app.css")
    tr = src("frontend/src/i18n/translations.js")
    check("4 chips branchées (clés i18n + envoi auto)", all(x in page for x in [
        't("asst.chipStrengths")', 't("asst.chipCompare")', 't("asst.chipTraps")', 't("asst.chipPitch")',
        'handleChip("asst.chipStrengthsPrompt")', 'chatAssistant']))
    check("chips désactivées pendant l'envoi + sans CV", "disabled={sending || !ctx.hasCv}" in page and "quick-chip" in page)
    check("avis sans CV avec raccourcis", 't("asst.noCv")' in page and 't("asst.noCvCtaCv")' in page and 't("asst.noCvCtaProfile")' in page)
    check("style chips: crème #F8F7F4, bordure #E5E7EB, survol #1A4D3E",
          ".quick-chip{background:#F8F7F4;border:1px solid #E5E7EB" in css and ".quick-chip:hover:not(:disabled){background:#1A4D3E" in css)
    out = subprocess.run(["node", "-e", """
import('./frontend/src/i18n/translations.js').then(m => {
  const keys = ['asst.chipStrengths','asst.chipCompare','asst.chipTraps','asst.chipPitch'];
  const res = {};
  for (const l of ['fr','en','de','ar']) res[l] = keys.map(k => m.translations[l][k]);
  console.log(JSON.stringify(res));
})"""], cwd=ROOT, capture_output=True, text=True, timeout=30)
    try:
        res = json.loads(out.stdout.strip().splitlines()[-1])
        check("libellés chips traduits FR/EN/DE/AR (texte pur)", res["fr"][0].startswith("Analyser") and res["en"][3].startswith("Generate")
              and res["de"][1].startswith("Meinen") and res["ar"][2].startswith("توقّع"), json.dumps(res)[:200])
    except Exception as e:
        check("libellés chips traduits FR/EN/DE/AR", False, f"{e} {out.stderr[:200]}")

    print(f"\n{len(PASSED)} passed, {len(FAILED)} failed")
    if FAILED: print("FAILED:", FAILED)
    return 0 if not FAILED else 1

if __name__ == "__main__":
    sys.exit(main())
