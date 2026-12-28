#!/usr/bin/env python3
"""Scripted demonstration of the full workflow with synthetic demo data.
Uses docs/demo/sample-cv.pdf + docs/demo/sample-jd.txt, answers 3 questions,
finishes the session and saves docs/demo/demo-report.pdf.
Requires backend on http://localhost:4001. Run: python3 tests/demo_workflow.py
"""
import json
import os
import subprocess
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BACKEND = os.environ.get("BACKEND_URL", "http://localhost:4001")


def call(method, path, payload=None, raw=False):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(f"{BACKEND}{path}", data=data,
                                 headers={"Content-Type": "application/json"} if data else {}, method=method)
    with urllib.request.urlopen(req) as r:
        body = r.read()
        return body if raw else json.loads(body or b"{}")


def main():
    cv_pdf = os.path.join(ROOT, "docs/demo/sample-cv.pdf")
    jd_path = os.path.join(ROOT, "docs/demo/sample-jd.txt")
    jd_text = open(jd_path).read()
    # Strip the "SAMPLE DEMO DATA" preamble line for the analysis input
    jd_text = "\n".join(l for l in jd_text.splitlines() if not l.startswith("SAMPLE DEMO DATA")).strip()
    job = {"title": "Frontend Developer", "company": "Beta Studio (demo)", "description": jd_text}

    print("1-2. Upload sample CV + sample JD ...")
    out = subprocess.run(["curl", "-s", "-F", f"cv=@{cv_pdf};type=application/pdf",
                          f"{BACKEND}/api/cv/upload"], capture_output=True, text=True)
    cv = json.loads(out.stdout)
    print(f"     extracted {cv['wordCount']} words from {cv['fileName']}")

    print("3-5. Analyze + match + generate questions ...")
    an = call("POST", "/api/analysis/match", {"cvText": cv["text"], "jobDescription": job})
    m, qs = an["matching"], an["questions"]["questions"]
    print(f"     match score {m['scorePercent']}%, {len(qs)} questions generated")

    print("6-7. Start simulation, answer 3 questions ...")
    sess = call("POST", "/api/interview/sessions",
                {"questions": qs, "jobAnalysis": an["jobAnalysis"], "matching": m})
    demo_answers = {
        "behavioral": ("When I was working on the interview preparation platform at Acme, our team had a tight deadline because the release date moved up. "
                       "My responsibility was the frontend dashboard. First I broke the work into small tasks, then I built the components with React and TypeScript, "
                       "and finally I tested everything with my teammate. For example, I redesigned the loading states, which reduced user complaints. "
                       "As a result, we delivered two days early, improved retention by 20%, and I learned to estimate better."),
        "technical": ("At Acme I built dashboards in React and TypeScript for 3 years, using REST APIs, and verified results with user testing, "
                      "which improved retention by 20 percent. I also used Git and Docker in daily workflows."),
        "hr": ("I am a frontend developer with 3 years of React and TypeScript experience at Acme. I want this role because it combines product work with REST APIs, "
               "and I enjoy building usable interfaces that measurably help users, for example when I improved retention by 20 percent on a preparation platform."),
    }
    answered = 0
    ordered = sorted(qs, key=lambda q: ["behavioral", "technical", "hr"].index(q["category"])
                     if q["category"] in demo_answers else 99)
    used_categories = set()
    for q in ordered:
        if q["category"] in demo_answers and q["category"] not in used_categories and answered < 3:
            used_categories.add(q["category"])
            r = call("POST", f"/api/interview/sessions/{sess['id']}/answers",
                     {"questionId": q["id"], "answer": demo_answers[q["category"]]})
            ev = [a for a in r["answers"] if a["questionId"] == q["id"]][0]["evaluation"]
            print(f"     [{q['category']}] score {ev['overallScore']}/100 — {ev['band']}")
            answered += 1

    print("8-9. Finish + build report ...")
    fin = call("POST", f"/api/interview/sessions/{sess['id']}/finish", {})
    print(f"     overall indicative score: {fin['summary']['overallIndicativeScore']}/100 "
          f"({fin['summary']['answeredCount']}/{fin['summary']['totalQuestions']} answered)")

    print("10. Download PDF report ...")
    pdf = call("GET", f"/api/interview/sessions/{sess['id']}/report.pdf", raw=True)
    out_path = os.path.join(ROOT, "docs/demo/demo-report.pdf")
    open(out_path, "wb").write(pdf)
    print(f"     saved {out_path} ({len(pdf)} bytes, header {pdf[:4]!r})")
    print(f"\nDemo session id: {sess['id']} — visible in the Results & Report page.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
