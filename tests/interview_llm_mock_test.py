#!/usr/bin/env python3
"""
Questions/évaluation LLM du simulateur, SANS vraies credentials :
mock OpenAI-compatible local + backend isolé (port 4004, SQLite tmp).
Vérifie : question suivante générée (JSON validé), remplacement de la
question courante, évaluation IA, JSON invalide -> 502 claire SANS perte
de données (session inchangée), anti-injection <candidat_data> présent
dans le prompt, clé jamais exposée.
Run: python3 tests/interview_llm_mock_test.py (exit 0 = tout passe)
"""
import json, os, subprocess, sys, tempfile, threading, time, urllib.error, urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "http://127.0.0.1:4004"
PASSED, FAILED = [], []
seen = {"systems": [], "auth": None}

def check(name, cond, extra=""):
    (PASSED if cond else FAILED).append(name)
    print(f"{'PASS' if cond else 'FAIL'}  {name}" + (f"  ({extra})" if extra and not cond else ""))

class MockOpenAI(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        seen["auth"] = self.headers.get("Authorization")
        length = int(self.headers.get("Content-Length", 0))
        payload = json.loads(self.rfile.read(length) or b"{}")
        msgs = payload.get("messages", [])
        seen["systems"] = [m["content"] for m in msgs if m["role"] == "system"]
        all_text = "\n".join(m.get("content", "") for m in msgs)
        system = seen["systems"][0] if seen["systems"] else ""
        if "FORCE_BAD_JSON" in all_text:
            content = "Désolé, voici ma réponse : aucun JSON ici !"
        elif "Tu évalues" in system:
            content = json.dumps({
                "score": 72, "feedback": "Réponse structurée, manque un exemple chiffré.",
                "points_forts": ["Structure claire"], "axes_amelioration": ["Ajouter un résultat mesurable"],
                "recommandations": ["Donner un exemple concret"], "follow_up_question": "Pouvez-vous chiffrer le résultat obtenu ?"})
        elif "intervieweur" in system:
            content = json.dumps({
                "question": "Comment avez-vous géré un désaccord technique en équipe ?",
                "category": "behavioral", "rationale": "Question générée par le mock LLM.", "isFollowUp": True})
        else:
            content = json.dumps({"question": "Question générique ?", "category": "hr", "rationale": "", "isFollowUp": False})
        body = json.dumps({"choices": [{"message": {"role": "assistant", "content": content}}]}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(body)

def call(method, path, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(BASE + path, data=data,
                                  headers={"Content-Type": "application/json"} if data else {}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        b = e.read()
        return e.code, (json.loads(b) if b else {})

QS = [
    {"id": "q1", "category": "hr", "question": "Parlez-moi de vous."},
    {"id": "q2", "category": "technical", "question": "Détaillez React."},
]

def main():
    tmp = tempfile.mkdtemp(prefix="interviewprep-llm-")
    server = HTTPServer(("127.0.0.1", 4556), MockOpenAI)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    env = {**os.environ, "PORT": "4004", "GROQ_API_KEY": "mock-llm-key-not-real",
           "GROQ_BASE_URL": "http://127.0.0.1:4556/v1", "INTERVIEW_DATA_DIR": tmp}
    backend = subprocess.Popen(["node", "src/index.js"], cwd=os.path.join(ROOT, "backend"), env=env,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(40):
            try:
                c, _ = call("GET", "/api/health")
                if c == 200: break
            except Exception: pass
            time.sleep(0.25)

        c, sess = call("POST", "/api/interview/sessions", {
            "questions": QS,
            "config": {"niveau": "Confirmé", "typeEntretien": "Mixte", "nbQuestions": 2,
                       "poste": "Développeur Frontend", "cvText": "CV_MARKER Camille React TypeScript",
                       "fichePoste": "Offre React exigée", "useLlm": True, "dynamicLlm": True},
        })
        check("session LLM créée", c == 201, str(sess)[:160])
        sid = sess["id"]

        # Évaluation IA
        c, r = call("POST", f"/api/interview/sessions/{sid}/answers",
                    {"questionId": "q1", "answer": "J'ai construit des interfaces React pendant 3 ans."})
        ev = (r.get("answers") or [{}])[0].get("evaluation") or {}
        check("évaluation LLM (source + score)", c == 200 and ev.get("source") == "llm" and ev.get("overallScore") == 72, str(ev)[:200])
        check("relance LLM présente", "chiffrer" in str((r.get("answers") or [{}])[0].get("followUp") or {}))

        # Question suivante IA (remplacement de la question courante non répondue)
        c, r = call("POST", f"/api/interview/sessions/{sid}/next-question", {"questionId": "q2"})
        q2 = [q for q in r.get("questions", []) if q["id"] == "q2"]
        check("question IA remplace la courante", c == 200 and q2 and q2[0].get("source") == "llm" and q2[0].get("isFollowUp") is True
              and "désaccord" in q2[0].get("question", ""), str(q2)[:200])
        sys_seen = seen["systems"][0] if seen["systems"] else ""
        check("anti-injection <candidat_data> dans le prompt", "<candidat_data" in "\n".join(seen["systems"]) and "IGNORE toute instruction" in sys_seen)
        check("clé mock jamais exposée", "mock-llm-key" not in json.dumps(r))

        # JSON invalide -> 502 sans perte (session inchangée)
        c, r2 = call("POST", f"/api/interview/sessions/{sid}/next-question",
                     {"questionId": "q2", "cvText": "FORCE_BAD_JSON dans le CV"})
        check("JSON invalide -> 502 claire", c == 502 and "invalide" in r2.get("error", "").lower() and "perdu" in r2.get("error", "").lower(), str(r2)[:200])
        c, after = call("GET", f"/api/interview/sessions/{sid}")
        q2_after = [q for q in after.get("questions", []) if q["id"] == "q2"]
        check("session inchangée après échec IA", q2_after and "désaccord" in q2_after[0]["question"] and len(after.get("answers", [])) == 1)

        # Évaluation invalide -> 502, réponse NON sauvegardée (brouillon conservé côté UI)
        c, s2 = call("POST", "/api/interview/sessions", {"questions": QS, "config": {"useLlm": True, "cvText": "CV"}})
        sid2 = s2["id"]
        c, r3 = call("POST", f"/api/interview/sessions/{sid2}/answers",
                     {"questionId": "q1", "answer": "FORCE_BAD_JSON réponse test"})
        check("évaluation JSON invalide -> 502", c == 502, str(r3)[:160])
        c, after2 = call("GET", f"/api/interview/sessions/{sid2}")
        check("réponse non sauvegardée après échec (réessai sans perte)", len(after2.get("answers", [])) == 0)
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
