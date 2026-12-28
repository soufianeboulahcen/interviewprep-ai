#!/usr/bin/env python3
"""
AI Assistant tests (not-configured mode against the main backend).

Covers: status endpoint (never leaks a key), conversation CRUD, rename,
delete, validation, and the honest 503 behaviour when no GROQ_API_KEY is
configured (user message must still be persisted). The configured-provider
path is covered separately by pointing a backend instance at a local mock
Groq-compatible (OpenAI-compatible) server (see README / test run notes).

Run with backend on http://localhost:4001:  python3 tests/assistant_test.py
Exit 0 = all passed.
"""
import json
import os
import sys
import urllib.error
import urllib.request

BACKEND = os.environ.get("BACKEND_URL", "http://localhost:4001")
PASSED, FAILED = [], []


def check(name, cond, extra=""):
    (PASSED if cond else FAILED).append(name)
    print(f"{'PASS' if cond else 'FAIL'}  {name}" + (f"  ({extra})" if extra and not cond else ""))


def call(method, path, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(f"{BACKEND}{path}", data=data,
                                 headers={"Content-Type": "application/json"} if data else {}, method=method)
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        body = e.read()
        return e.code, (json.loads(body) if body else {})


def main():
    c, st = call("GET", "/api/assistant/status")
    check("status endpoint shape", c == 200 and "configured" in st and "model" in st)
    check("status never leaks a key", "apiKey" not in json.dumps(st) and "sk-" not in json.dumps(st))
    configured = bool(st.get("configured"))

    c, conv = call("POST", "/api/assistant/conversations", {})
    check("create conversation (201 + welcome)", c == 201 and conv["messages"][0]["role"] == "assistant")
    cid = conv["id"]

    c, lst = call("GET", "/api/assistant/conversations")
    check("list conversations", c == 200 and any(x["id"] == cid for x in lst["conversations"]))

    c, got = call("GET", f"/api/assistant/conversations/{cid}")
    check("get conversation", c == 200 and got["id"] == cid)

    c, ren = call("PATCH", f"/api/assistant/conversations/{cid}", {"title": "My prep chat (test)"})
    check("rename conversation", c == 200 and ren["title"] == "My prep chat (test)")
    check("rename validation (400)", call("PATCH", f"/api/assistant/conversations/{cid}", {"title": " "})[0] == 400)
    check("unknown conversation 404", call("GET", "/api/assistant/conversations/nope")[0] == 404)

    # message validation
    check("empty message rejected (400)", call("POST", f"/api/assistant/conversations/{cid}/messages", {"content": "  "})[0] == 400)
    check("overlong message rejected (400)", call("POST", f"/api/assistant/conversations/{cid}/messages", {"content": "x" * 4001})[0] == 400)

    c, resp = call("POST", f"/api/assistant/conversations/{cid}/messages",
                   {"content": "What skills does my CV show?", "context": {"cvText": "Jane Doe. React TypeScript."}})
    if not configured:
        check("not configured -> honest 503 with code", c == 503 and "llm_not_configured" in json.dumps(resp), f"{c} {resp}")
        c2, got2 = call("GET", f"/api/assistant/conversations/{cid}")
        check("user message persisted despite 503",
              any(m["role"] == "user" and "skills" in m["content"] for m in got2["messages"]))
        check("no fake assistant reply invented", len([m for m in got2["messages"] if m["role"] == "assistant"]) == 1)
    else:
        check("configured -> assistant reply received", c == 200 and any(m["role"] == "assistant" and len(m["content"]) > 1 for m in resp.get("messages", [])))

    c, d = call("DELETE", f"/api/assistant/conversations/{cid}")
    check("delete conversation", c == 200 and d.get("deleted") is True)
    check("deleted conversation gone (404)", call("GET", f"/api/assistant/conversations/{cid}")[0] == 404)
    check("delete unknown (404)", call("DELETE", "/api/assistant/conversations/nope")[0] == 404)

    # frontend module serving
    fe = os.environ.get("FRONTEND_URL", "http://localhost:5174")
    req = urllib.request.Request(f"{fe}/src/pages/AssistantPage.jsx")
    try:
        with urllib.request.urlopen(req) as r:
            check("FE AssistantPage served", r.status == 200)
    except Exception as e:  # noqa: BLE001
        check("FE AssistantPage served", False, str(e))

    print(f"\n{len(PASSED)} passed, {len(FAILED)} failed")
    if FAILED:
        print("FAILED:", FAILED)
    return 0 if not FAILED else 1


if __name__ == "__main__":
    sys.exit(main())
