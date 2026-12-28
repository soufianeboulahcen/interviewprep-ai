#!/usr/bin/env python3
"""
Provider-integration test WITHOUT real credentials:
spins up a local mock Groq-compatible (OpenAI-compatible) server + a backend
instance pointed at it (GROQ_BASE_URL), then verifies:
  - a real HTTP chat-completions round trip through our provider layer,
  - the Authorization header is sent (key stays server-side),
  - the context system prompt reaches the provider (CV marker present),
  - conversation history is passed on the second turn,
  - provider 429 maps to a clean 429 for the client,
  - the mock key never appears in any API response.

Run: python3 tests/assistant_provider_mock_test.py   (exit 0 = all passed)
"""
import json
import os
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PASSED, FAILED = [], []
seen = {"auth": None, "systems": [], "last_role_count": 0}


def check(name, cond, extra=""):
    (PASSED if cond else FAILED).append(name)
    print(f"{'PASS' if cond else 'FAIL'}  {name}" + (f"  ({extra})" if extra and not cond else ""))


class MockOpenAI(BaseHTTPRequestHandler):
    def log_message(self, *a):  # silence
        pass

    def do_POST(self):
        seen["auth"] = self.headers.get("Authorization")
        length = int(self.headers.get("Content-Length", 0))
        payload = json.loads(self.rfile.read(length) or b"{}")
        msgs = payload.get("messages", [])
        seen["systems"] = [m["content"] for m in msgs if m["role"] == "system"]
        seen["last_role_count"] = len(msgs)
        last_user = next((m["content"] for m in reversed(msgs) if m["role"] == "user"), "")
        if "RATE_LIMIT_ME" in last_user:
            self.send_response(429)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"error":{"message":"mock rate limit"}}')
            return
        system = seen["systems"][0] if seen["systems"] else ""
        has_cv = "CV_MARKER_REACT" in system
        reply = f"Mock reply (cv_context={'yes' if has_cv else 'no'}, history_msgs={len(msgs)}): noted — {last_user[:60]}"
        body = json.dumps({"choices": [{"message": {"role": "assistant", "content": reply}}]}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(body)


def call(method, path, payload=None, base="http://127.0.0.1:4003"):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(f"{base}{path}", data=data,
                                 headers={"Content-Type": "application/json"} if data else {}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        b = e.read()
        return e.code, (json.loads(b) if b else {})


def main():
    import tempfile
    tmp = tempfile.mkdtemp(prefix="assistant-mock-")
    server = HTTPServer(("127.0.0.1", 4555), MockOpenAI)
    threading.Thread(target=server.serve_forever, daemon=True).start()

    env = {**os.environ, "PORT": "4003", "GROQ_API_KEY": "mock-test-key-not-real",
           "GROQ_BASE_URL": "http://127.0.0.1:4555/v1", "GROQ_MODEL": "openai/gpt-oss-20b",
           "INTERVIEW_DATA_DIR": tmp}
    env.pop("OPENAI_API_KEY", None)
    backend = subprocess.Popen(["node", "src/index.js"], cwd=os.path.join(ROOT, "backend"),
                               env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(40):
            try:
                c, _ = call("GET", "/api/health")
                if c == 200:
                    break
            except Exception:
                pass
            time.sleep(0.25)

        c, st = call("GET", "/api/assistant/status")
        check("mock backend reports configured", c == 200 and st["configured"] is True)
        check("status does not leak key", "mock-test-key" not in json.dumps(st))

        c, conv = call("POST", "/api/assistant/conversations", {})
        cid = conv["id"]
        c, r = call("POST", f"/api/assistant/conversations/{cid}/messages",
                    {"content": "What skills are in my CV?",
                     "context": {"cvText": "Jane Doe CV_MARKER_REACT TypeScript Docker", "job": {"title": "Frontend Developer", "description": "React role"}}})
        replies = [m for m in r.get("messages", []) if m["role"] == "assistant"]
        check("round-trip reply received", c == 200 and len(replies) >= 2 and "Mock reply" in replies[-1]["content"], f"{c} {str(r)[:200]}")
        check("Authorization header sent to provider", seen["auth"] == "Bearer mock-test-key-not-real")
        check("CV context reached provider system prompt", bool(seen["systems"]) and "CV_MARKER_REACT" in seen["systems"][0])
        check("key not in chat response", "mock-test-key-not-real" not in json.dumps(r))

        c, r2 = call("POST", f"/api/assistant/conversations/{cid}/messages", {"content": "And my second question?"})
        check("history passed on second turn", c == 200 and seen["last_role_count"] >= 4, f"msgs={seen['last_role_count']}")

        c, r3 = call("POST", f"/api/assistant/conversations/{cid}/messages", {"content": "RATE_LIMIT_ME please"})
        check("provider 429 mapped cleanly", c == 429 and "rate limit" in r3.get("error", "").lower(), f"{c} {r3}")
        check("429 response leaks no key/body", "mock-test-key" not in json.dumps(r3) and "mock rate limit" not in json.dumps(r3))
    finally:
        backend.terminate()
        try:
            backend.wait(timeout=5)
        except Exception:
            backend.kill()
        server.shutdown()

    print(f"\n{len(PASSED)} passed, {len(FAILED)} failed")
    if FAILED:
        print("FAILED:", FAILED)
    return 0 if not FAILED else 1


if __name__ == "__main__":
    sys.exit(main())
