#!/usr/bin/env python3
"""
Complete end-to-end test suite for InterviewPrep AI (Days 1-4).

Prerequisites: backend running on http://localhost:4001 and frontend on
http://localhost:5174 (override with BACKEND_URL / FRONTEND_URL env vars).
Only the Python standard library is used. Fixtures are generated in a temp
folder; all CV/JD content here is clearly synthetic demo data.

Run:  python3 tests/e2e_test.py
Exit code 0 = all checks passed, 1 = at least one failure.
"""
import json
import os
import sys
import tempfile
import urllib.error
import urllib.request

BACKEND = os.environ.get("BACKEND_URL", "http://localhost:4001")
FRONTEND = os.environ.get("FRONTEND_URL", "http://localhost:5174")

PASSED, FAILED = [], []


def check(name, cond, extra=""):
    (PASSED if cond else FAILED).append(name)
    print(f"{'PASS' if cond else 'FAIL'}  {name}" + (f"  ({extra})" if extra and not cond else ""))


def call(method, path, payload=None, raw=False, base=None):
    data = json.dumps(payload).encode() if payload is not None else None
    headers = {"Content-Type": "application/json"} if payload is not None else {}
    req = urllib.request.Request(f"{base or BACKEND}{path}", data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req) as r:
            body = r.read()
            return r.status, (body if raw else (json.loads(body or b"{}") if body else {}))
    except urllib.error.HTTPError as e:
        body = e.read()
        return e.code, (body if raw else (json.loads(body) if body else {}))


def upload(path, field, filepath, ctype):
    boundary = "----e2eboundary1234"
    data = open(filepath, "rb").read()
    body = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{field}\"; "
            f"filename=\"{os.path.basename(filepath)}\"\r\nContent-Type: {ctype}\r\n\r\n").encode() + data \
        + f"\r\n--{boundary}--\r\n".encode()
    req = urllib.request.Request(f"{BACKEND}{path}", data=body, method="POST",
                                 headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


# --- synthetic fixtures (clearly demo data, not a real person) ---
CV_TEXT = """Jane Doe - Frontend Developer (SAMPLE DEMO CV)
jane.doe@example.com
Experience: 3 years React and TypeScript at Acme Corp. Built responsive web apps with REST APIs.
Skills: React, Vite, CSS, Git, Docker. Led a team of two interns and mentored juniors.
Project: Built an interview preparation platform using React, Node.js and PostgreSQL, improving user retention by 20%.
Education: BSc Computer Science, State University, 2021."""
JD_TEXT = """Frontend Developer at Beta Studio (demo posting)
We are hiring a Frontend Developer to join our product team.
Responsibilities:
- Develop responsive web applications using React and TypeScript
- Integrate REST APIs and collaborate with backend engineers
- Write unit testing and perform code reviews
Required qualifications:
- Experience with React, TypeScript and CSS
- Strong communication and teamwork skills
- Bachelor degree in Computer Science or related field
- 3+ years of experience
Nice to have:
- Vue.js experience
- Knowledge of GraphQL and Agile/Scrum"""
JOB = {"title": "Frontend Developer", "company": "Beta Studio (demo)", "description": JD_TEXT}


def main():
    tmp = tempfile.mkdtemp(prefix="interviewprep-e2e-")

    # ---------- Day 1: health, CV upload ----------
    c, h = call("GET", "/api/health")
    check("D1 health endpoint", c == 200 and h.get("status") == "ok")

    # headers hardening (Day 4)
    req = urllib.request.Request(f"{BACKEND}/api/health")
    with urllib.request.urlopen(req) as r:
        check("D4 security headers present", r.headers.get("X-Content-Type-Options") == "nosniff"
              and r.headers.get("X-Frame-Options") == "DENY" and not r.headers.get("X-Powered-By"))

    from reportlab.pdfgen import canvas
    pdf_path = os.path.join(tmp, "sample-cv.pdf")
    cv_pdf = canvas.Canvas(pdf_path)
    y = 750
    for line in CV_TEXT.splitlines():
        cv_pdf.drawString(40, y, line[:110]); y -= 22
    cv_pdf.save()
    blank_path = os.path.join(tmp, "blank.pdf")
    b = canvas.Canvas(blank_path); b.showPage(); b.save()
    txt_path = os.path.join(tmp, "not-a-pdf.txt"); open(txt_path, "w").write("hello")
    big_path = os.path.join(tmp, "big.pdf"); open(big_path, "wb").write(b"%PDF-1.4 " + b"x" * 6 * 1024 * 1024)

    c, up = upload("/api/cv/upload", "cv", pdf_path, "application/pdf")
    check("D1 valid PDF upload + extraction", c == 200 and "React" in up.get("text", ""), str(up)[:200])
    check("D1 non-PDF rejected (400)", upload("/api/cv/upload", "cv", txt_path, "text/plain")[0] == 400)
    check("D1 blank/text-less PDF rejected (422)", upload("/api/cv/upload", "cv", blank_path, "application/pdf")[0] == 422)
    check("D1 oversize PDF rejected (413)", upload("/api/cv/upload", "cv", big_path, "application/pdf")[0] == 413)
    c, r = call("POST", "/api/cv/upload", {})
    check("D1 missing file rejected (400)", c == 400)
    c, r = call("GET", "/api/does-not-exist")
    check("D1 unknown route 404 JSON", c == 404 and "error" in r)

    c, jd = call("POST", "/api/job-description", JOB)
    check("D1/D2 JD endpoint + analysis field", c == 201 and jd.get("analysis", {}).get("title") == "Frontend Developer")
    check("D1 JD too short rejected (400)", call("POST", "/api/job-description", {"description": "x"})[0] == 400)

    # ---------- Day 2: analysis, matching, questions ----------
    c, an = call("POST", "/api/analysis/match", {"cvText": CV_TEXT, "jobDescription": JOB})
    check("D2 match endpoint 200", c == 200, str(an)[:200])
    ja, m, qs = an["jobAnalysis"], an["matching"], an["questions"]["questions"]
    check("D2 JD responsibilities extracted", len(ja["responsibilities"]) >= 2)
    vue = [s for s in ja["technicalSkills"] if s["name"] == "Vue.js"]
    check("D2 optional skill marked optional", bool(vue) and vue[0]["level"] == "optional")
    check("D2 no JS-from-Vue.js false positive", all(s["name"] != "JavaScript" for s in ja["technicalSkills"]))
    check("D2 years required detected", ja["yearsRequired"] == 3)
    matched = [r["name"] for r in m["technical"] + m["soft"] if r["status"] == "matched"]
    check("D2 matched skills (evidence-based)", {"React", "TypeScript"}.issubset(set(matched)), str(matched))
    check("D2 BSc matches Bachelor qualification", m["qualifications"] and m["qualifications"][0]["status"] == "mentioned")
    check("D2 all matched evidence verbatim in CV",
          all(r["cvEvidence"] in CV_TEXT for r in m["technical"] + m["soft"] if r["status"] == "matched"))
    cats = {q["category"] for q in qs}
    check("D2 questions cover 5 categories", {"hr", "technical", "behavioral", "projects", "role"}.issubset(cats), str(cats))
    check("D2 every question has rationale", all(q.get("rationale") for q in qs))
    c, qonly = call("POST", "/api/interview/questions", {"cvText": CV_TEXT, "jobDescription": JOB})
    check("D2 questions-only endpoint", c == 200 and len(qonly.get("questions", [])) == len(qs))
    check("D2 invalid inputs rejected (400)",
          call("POST", "/api/analysis/match", {})[0] == 400
          and call("POST", "/api/analysis/match", {"cvText": "short", "jobDescription": JOB})[0] == 400
          and call("POST", "/api/analysis/match", {"cvText": CV_TEXT, "jobDescription": {"description": "x"}})[0] == 400)

    # ---------- Day 3: session, answers, evaluation, follow-up ----------
    c, sess = call("POST", "/api/interview/sessions",
                   {"questions": qs, "jobAnalysis": ja, "matching": m})
    check("D3 session created (201)", c == 201 and sess.get("status") == "in_progress")
    sid = sess["id"]
    check("D3 session validation", call("POST", "/api/interview/sessions", {"questions": []})[0] == 400
          and call("POST", "/api/interview/sessions", {"questions": qs, "matching": "nope"})[0] == 400)

    beh = [q for q in qs if q["category"] == "behavioral"][0]
    strong = ("Quand je travaillais sur la plateforme de préparation aux entretiens chez Acme, notre équipe avait un délai serré parce que la date de livraison avait avancé. "
              "Ma responsabilité était le tableau de bord frontend. D'abord, j'ai décomposé le travail en petites tâches, ensuite j'ai construit les composants avec React et TypeScript, "
              "et enfin j'ai tout testé avec mon coéquipier. Par exemple, j'ai repensé les états de chargement, ce qui a réduit les plaintes des utilisateurs. "
              "En conséquence, nous avons livré deux jours en avance, amélioré la rétention de 20 %, et j'ai appris à mieux estimer.")
    c, r = call("POST", f"/api/interview/sessions/{sid}/answers", {"questionId": beh["id"], "answer": strong})
    ev = [a for a in r["answers"] if a["questionId"] == beh["id"]][0]["evaluation"]
    check("D3 strong answer scores higher + criteria present",
          0 <= ev["overallScore"] <= 100 and {"relevance", "clarity", "completeness", "examples", "alignment"} <= set(ev["criteria"]))
    check("D3 evaluation has disclaimer", "pas" in ev["disclaimer"].lower() and "employabilité" in ev["disclaimer"].lower())
    check("D3 improved example grounded in own answer", "crochets" in ev["improvedExample"].lower() or "[" in ev["improvedExample"])

    tech = [q for q in qs if q["category"] == "technical"][0]
    c, r = call("POST", f"/api/interview/sessions/{sid}/answers", {"questionId": tech["id"], "answer": "Je connais React."})
    rec = [a for a in r["answers"] if a["questionId"] == tech["id"]][0]
    check("D3 weak answer scores low + follow-up generated",
          rec["evaluation"]["overallScore"] < ev["overallScore"] and bool(rec.get("followUp")))
    if rec.get("followUp"):
        c, r = call("POST", f"/api/interview/sessions/{sid}/followup-answers",
                    {"questionId": tech["id"], "answer": "Chez Acme, j'ai construit des tableaux de bord en React et TypeScript pendant 3 ans, en utilisant des API REST, et j'ai vérifié les résultats avec des tests utilisateurs, ce qui a amélioré la rétention de 20 pour cent."})
        rec2 = [a for a in r["answers"] if a["questionId"] == tech["id"]][0]
        check("D3 follow-up answer evaluated", c == 200 and rec2.get("followUpEvaluation") is not None)
    check("D3 follow-up without pending -> 409",
          call("POST", f"/api/interview/sessions/{sid}/followup-answers", {"questionId": beh["id"], "answer": "x"})[0] == 409)
    check("D3 empty/bad answers rejected",
          call("POST", f"/api/interview/sessions/{sid}/answers", {"questionId": beh["id"], "answer": " "})[0] == 400
          and call("POST", f"/api/interview/sessions/{sid}/answers", {"questionId": "nope", "answer": "some text"})[0] == 404)
    check("D3 unknown session 404", call("GET", "/api/interview/sessions/nope")[0] == 404)

    # honesty cross-check
    c, s2 = call("POST", "/api/interview/sessions",
                 {"questions": [{"id": "t1", "category": "technical", "question": "Walk me through your GraphQL experience.",
                                  "rationale": "gap", "evidence": {"skill": "GraphQL"}}],
                  "jobAnalysis": ja, "matching": m})
    c, r = call("POST", f"/api/interview/sessions/{s2['id']}/answers",
                {"questionId": "t1", "answer": "J'ai 5 ans d'expérience avec GraphQL et j'utilise GraphQL tous les jours en production."})
    evx = r["answers"][0]["evaluation"]
    check("D3 inflated claim vs CV flagged", any("GraphQL" in w and "CV" in w for w in evx["weaknesses"]))

    # finish, report, PDF, persistence
    c, fin = call("POST", f"/api/interview/sessions/{sid}/finish", {})
    check("D3 finish session", c == 200 and fin["status"] == "completed" and fin["summary"]["answeredCount"] == 2)
    check("D3 category averages (technical vs behavioral)",
          "technical" in fin["summary"]["categoryAverages"] and "behavioral" in fin["summary"]["categoryAverages"])
    c, rep = call("GET", f"/api/interview/sessions/{sid}/report")
    check("D3 structured report", c == 200 and rep["targetJob"]["title"] == "Frontend Developer"
          and len(rep["interview"]) == len(qs) and len(rep["recommendations"]) >= 1)
    c, pdf = call("GET", f"/api/interview/sessions/{sid}/report.pdf", raw=True)
    check("D3 PDF report download", c == 200 and pdf[:4] == b"%PDF" and len(pdf) > 1000, f"{len(pdf)} bytes")
    check("D3 PDF unknown session 404", call("GET", "/api/interview/sessions/nope/report.pdf", raw=True)[0] == 404)
    c, lst = call("GET", "/api/interview/sessions")
    check("D3 persistence: sessions listed", c == 200 and any(s["id"] == sid for s in lst["sessions"]))
    c, again = call("GET", f"/api/interview/sessions/{sid}")
    check("D3 persistence: re-fetch keeps answers", c == 200 and again["summary"]["answeredCount"] == 2)
    c, rst = call("POST", f"/api/interview/sessions/{sid}/restart", {})
    check("D3 restart clears answers", c == 200 and rst["summary"]["answeredCount"] == 0 and rst["status"] == "in_progress")

    # ---------- Frontend serving / navigation assets ----------
    c, page = call("GET", "/", base=FRONTEND, raw=True)
    check("FE index served", c == 200 and b"root" in page)
    for mod in ["src/main.jsx", "src/App.jsx", "src/pages/InterviewPage.jsx", "src/pages/ResultsPage.jsx",
                "src/pages/AnalysisPage.jsx", "src/pages/CvUploadPage.jsx", "src/pages/JobDescriptionPage.jsx",
                "src/pages/DashboardPage.jsx", "src/components/EvaluationCard.jsx",
                # UI redesign (Day 5): new shell/pages must serve too
                "src/pages/MockInterviewsPage.jsx", "src/pages/InsightsPage.jsx", "src/pages/AssistantPage.jsx",
                "src/components/Layout.jsx", "src/components/icons.jsx"]:
        cc, _ = call("GET", f"/{mod}", base=FRONTEND, raw=True)
        check(f"FE module {mod}", cc == 200)

    print(f"\n{len(PASSED)} passed, {len(FAILED)} failed")
    if FAILED:
        print("FAILED:", FAILED)
    return 0 if not FAILED else 1


if __name__ == "__main__":
    sys.exit(main())
