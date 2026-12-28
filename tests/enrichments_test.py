#!/usr/bin/env python3
"""
Les 5 enrichissements :
  1. Profils exemples 1-clic (structure 3 profils × 4 langues + branchement UI)
  2. Match score à la création (LLM mocké, persisté, repli déterministe)
  3. Endpoint indice (2-3 pistes, anti-injection, JSON invalide -> 502 sans perte)
  4. Vocal natif (source : speechSynthesis + SpeechRecognition + locales)
  5. Exemples de réponses idéales au bilan (LLM mocké + déterministe, export .md)
Run: python3 tests/enrichments_test.py (exit 0 = tout passe)
"""
import json, os, re, sqlite3, subprocess, sys, tempfile, threading, time, urllib.error, urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PASSED, FAILED = [], []
seen = {"systems": []}

def check(name, cond, extra=""):
    (PASSED if cond else FAILED).append(name)
    print(f"{'PASS' if cond else 'FAIL'}  {name}" + (f"  ({extra})" if extra and not cond else ""))

IDEAL_TXT = "Exemple idéal personnalisé : réponse structurée STAR avec un résultat mesurable et honnête."

class MockOpenAI(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        payload = json.loads(self.rfile.read(length) or b"{}")
        msgs = payload.get("messages", [])
        seen["systems"] = [m["content"] for m in msgs if m["role"] == "system"]
        all_text = "\n".join(m.get("content", "") for m in msgs)
        system = seen["systems"][0] if seen["systems"] else ""
        if "FORCE_BAD_JSON" in all_text:
            content = "réponse sans json"
        elif "score d'adéquation" in system:
            content = json.dumps({"scorePercent": 82, "matchedSkills": ["React", "TypeScript"], "skillsToStrengthen": ["Docker"]})
        elif "pistes de structure" in system:
            content = json.dumps({"pistes": ["Commencez par le contexte en une phrase", "Donnez une action concrète avec un verbe d'action", "Terminez par le résultat mesurable"]})
        elif "exemples de réponses idéales" in system:
            ids = re.findall(r"(?m)^(q\d+) \[", all_text) or ["q1"]
            content = json.dumps({"exemples": [{"questionId": i, "exemple": IDEAL_TXT} for i in ids]})
        elif "Tu évalues" in system:
            content = json.dumps({"score": 68, "feedback": "Bon début.", "points_forts": ["Clair"],
                                  "axes_amelioration": ["Exemple chiffré"], "recommandations": ["Illustrer"],
                                  "follow_up_question": None})
        else:
            content = json.dumps({"question": "Question suivante ?", "category": "hr", "rationale": "mock", "isFollowUp": False})
        body = json.dumps({"choices": [{"message": {"role": "assistant", "content": content}}]}).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.end_headers()
        self.wfile.write(body)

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

QS = [{"id": "q1", "category": "technical", "question": "Décrivez un projet React.", "evidence": {"skill": "React"}},
      {"id": "q2", "category": "hr", "question": "Parlez-moi de vous."}]
ANS = "J'ai construit des interfaces React et TypeScript en équipe, avec des tests, ce qui a amélioré la performance de 20 %."

def main():
    BASE = "http://127.0.0.1:4010"
    tmp = tempfile.mkdtemp(prefix="enrich-llm-")
    server = HTTPServer(("127.0.0.1", 4559), MockOpenAI)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    backend = start_backend(4010, tmp, {"GROQ_API_KEY": "mock-not-real", "GROQ_BASE_URL": "http://127.0.0.1:4559/v1"})
    try:
        assert wait_health(BASE)
        # 2) Match score à la création (LLM)
        c, sess = call(BASE, "POST", "/api/interview/sessions", {
            "questions": QS,
            "config": {"langue": "en", "useLlm": True, "cvText": "CV React TypeScript Docker",
                       "fichePoste": "Offre React TypeScript exigée", "poste": "Frontend Developer"}})
        ms = sess.get("matchScore") or {}
        check("match score LLM à la création (82%)", c == 201 and ms.get("scorePercent") == 82
              and ms.get("matchedSkills") == ["React", "TypeScript"] and ms.get("skillsToStrengthen") == ["Docker"], str(ms))
        sid = sess["id"]
        c, got = call(BASE, "GET", f"/api/interview/sessions/{sid}")
        check("match score persisté (relecture)", (got.get("matchScore") or {}).get("scorePercent") == 82)

        # 3) Indice IA
        c, r = call(BASE, "POST", f"/api/interview/sessions/{sid}/indice", {"questionId": "q1", "draft": "", "langue": "en"})
        check("indice: 3 pistes", c == 200 and len((r.get("indice") or {}).get("pistes", [])) == 3, str(r)[:200])
        sys_seen = "\n".join(seen["systems"])
        check("indice: anti-injection + langue cible EN", "<candidat_data" in sys_seen and "[LANGUE CIBLE : English]" in sys_seen)
        c, r = call(BASE, "POST", f"/api/interview/sessions/{sid}/indice", {"questionId": "q1", "draft": "FORCE_BAD_JSON"})
        check("indice: JSON invalide -> 502", c == 502 and "invalide" in r.get("error", "").lower(), str(r)[:160])
        c, got = call(BASE, "GET", f"/api/interview/sessions/{sid}")
        check("indice échoué: session inchangée", len(got.get("answers", [])) == 0)

        # 5) Bilan + réponses idéales (LLM)
        call(BASE, "POST", f"/api/interview/sessions/{sid}/answers", {"questionId": "q1", "answer": ANS})
        c, r = call(BASE, "POST", f"/api/interview/sessions/{sid}/bilan", {"langue": "en"})
        bilan = r.get("bilan") or {}
        raw_ideals = bilan.get("idealExamples") or {}
        ideals = ({e["questionId"]: e["exemple"] for e in raw_ideals if e.get("questionId")}
                  if isinstance(raw_ideals, list) else raw_ideals)
        check("bilan LLM: exemples idéaux q1+q2", c == 200 and ideals.get("q1") == IDEAL_TXT and ideals.get("q2") == IDEAL_TXT, str(ideals)[:160])
        c, r = call(BASE, "GET", f"/api/interview/sessions/{sid}/report")
        ent = (r.get("interview") or [{}])[0]
        check("rapport JSON: idealExample par échange", ent.get("idealExample") == IDEAL_TXT, str(ent.get("idealExample"))[:120])
        c, md = call(BASE, "GET", f"/api/interview/sessions/{sid}/report.md", raw=True)
        check("export .md: bloc réponse idéale EN", c == 200 and "Example of an ideal answer" in md and IDEAL_TXT in md, md[:300])
        db = sqlite3.connect(os.path.join(tmp, "interviewprep.sqlite"))
        row = db.execute("SELECT ideal_examples FROM bilans WHERE session_id=?", (sid,)).fetchone()
        check("SQLite: ideal_examples persisté", row is not None and "q1" in row[0], str(row)[:120])
        db.close()
    finally:
        stop(backend); server.shutdown()

    # --- Repli déterministe (aucune clé) ---
    BASE2 = "http://127.0.0.1:4011"
    tmp2 = tempfile.mkdtemp(prefix="enrich-det-")
    backend2 = start_backend(4011, tmp2, {"GROQ_API_KEY": ""})
    try:
        assert wait_health(BASE2)
        c, sess = call(BASE2, "POST", "/api/interview/sessions",
                       {"questions": QS, "config": {"langue": "fr", "useLlm": False}})
        check("sans LLM: matchScore null (repli UI déterministe)", c == 201 and sess.get("matchScore") is None)
        sid2 = sess["id"]
        c, r = call(BASE2, "POST", f"/api/interview/sessions/{sid2}/indice", {"questionId": "q1"})
        check("sans LLM: indice -> 503 honnête", c == 503)
        call(BASE2, "POST", f"/api/interview/sessions/{sid2}/skip", {"questionId": "q2"})
        call(BASE2, "POST", f"/api/interview/sessions/{sid2}/answers", {"questionId": "q1", "answer": ANS})
        c, r = call(BASE2, "POST", f"/api/interview/sessions/{sid2}/bilan", {})
        raw2 = (r.get("bilan") or {}).get("idealExamples") or {}
        ideals = ({e["questionId"]: e["exemple"] for e in raw2 if e.get("questionId")}
                  if isinstance(raw2, list) else raw2)
        check("bilan déterministe: exemples pour q1 ET question passée q2",
              c == 200 and len(ideals.get("q1", "")) > 40 and len(ideals.get("q2", "")) > 40, str(list(ideals.keys())))
        c, md = call(BASE2, "GET", f"/api/interview/sessions/{sid2}/report.md", raw=True)
        check("export .md déterministe: Exemple de réponse attendue (sans emoji)", "Exemple de réponse attendue" in md and "✨" not in md)
    finally:
        stop(backend2)

    # --- 1) Profils 1-clic : structure 3×4 langues (node) ---
    out = subprocess.run(["node", "-e", """
import('./frontend/src/data/demoProfiles.js').then(m => {
  const res = {};
  for (const [id, p] of Object.entries(m.DEMO_PROFILES)) {
    res[id] = {};
    for (const l of ['fr','en','de','ar']) res[id][l] = Boolean(p[l]?.poste && p[l]?.fiche?.length > 100 && p[l]?.cv?.length > 100);
  }
  console.log(JSON.stringify(res));
})"""], cwd=ROOT, capture_output=True, text=True, timeout=30)
    try:
        res = json.loads(out.stdout.strip().splitlines()[-1])
        check("profils: 3 profils × 4 langues complets", all(all(v.values()) for v in res.values()) and set(res) == {"fullstack", "data", "pm"}, json.dumps(res))
    except Exception as e:
        check("profils: 3 profils × 4 langues complets", False, f"{e} {out.stderr[:200]}")

    # --- 4) Vocal natif + branchements UI (source) ---
    def src(rel):
        with open(os.path.join(ROOT, rel), encoding="utf-8") as f: return f.read()
    voice = src("frontend/src/services/voice.js")
    mock = src("frontend/src/pages/MockInterviewsPage.jsx")
    interview = src("frontend/src/pages/InterviewPage.jsx")
    results = src("frontend/src/pages/ResultsPage.jsx")
    check("vocal: speechSynthesis + SpeechRecognition + locales", "speechSynthesis" in voice and "SpeechRecognition" in voice
          and all(x in voice for x in ["fr-FR", "en-US", "de-DE", "ar-SA"]))
    check("simulation: écouter + dicter + indice + carte match", all(x in interview for x in [
        't("vocal.listen")', 't("vocal.dictate")', 't("indice.btn")', 't("match.cardTitle")', "interview-layout", "handleDictate", "handleIndice"]))
    check("profils 1-clic branchés (analyse + session auto)", "handleProfile" in mock and "getDemoProfile" in mock and 't("profile.fullstack")' in mock and "analyzeMatch(prof.cv, jd)" in mock)
    check("bilan: bloc réponse idéale + génération IA", 't("ideal.title")' in results and "generateBilan" in results and 't("ideal.generate")' in results)

    print(f"\n{len(PASSED)} passed, {len(FAILED)} failed")
    if FAILED: print("FAILED:", FAILED)
    return 0 if not FAILED else 1

if __name__ == "__main__":
    sys.exit(main())
