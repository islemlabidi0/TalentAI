"""
TalentAI M5 — Python stdlib HTTP scoring microservice.
Runs on http://127.0.0.1:8000 by default (configurable via ML_SERVICE_HOST / ML_SERVICE_PORT).
"""

from __future__ import annotations

import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict

from ats import analyze_cv
from metrics import compute_metrics
from scoring import WEIGHTS, evaluate_application


class ScoringHandler(BaseHTTPRequestHandler):
    def _send_json(self, code: int, payload: Dict[str, Any]) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        body = self.rfile.read(length)
        return json.loads(body.decode("utf-8"))

    def log_message(self, format: str, *args: Any) -> None:
        if os.environ.get("ML_SERVICE_QUIET") == "1":
            return
        print(f"[ml-service] {self.address_string()} - {format % args}")

    def do_GET(self) -> None:
        if self.path == "/health":
            self._send_json(200, {"status": "ok", "service": "m5-ml-service", "weights": WEIGHTS})
            return
        self._send_json(404, {"error": "Not found"})

    def do_POST(self) -> None:
        try:
            payload = self._read_json()
        except (ValueError, json.JSONDecodeError) as exc:
            self._send_json(400, {"error": f"Invalid JSON: {exc}"})
            return

        if self.path == "/score":
            candidate = payload.get("candidate")
            job = payload.get("job")
            if not isinstance(candidate, dict) or not isinstance(job, dict):
                self._send_json(400, {"error": "Body must include 'candidate' and 'job' objects"})
                return
            result = evaluate_application(candidate, job)
            self._send_json(200, result)
            return

        if self.path == "/score/batch":
            items = payload.get("items")
            if not isinstance(items, list):
                self._send_json(400, {"error": "Body must include 'items' list"})
                return
            results = []
            for entry in items:
                if not isinstance(entry, dict):
                    continue
                results.append(evaluate_application(entry.get("candidate") or {}, entry.get("job") or {}))
            self._send_json(200, {"results": results})
            return

        if self.path == "/ats":  # M3: CV quality score
            text = payload.get("text")
            if not isinstance(text, str):
                self._send_json(400, {"error": "Body must include 'text' string"})
                return
            self._send_json(200, analyze_cv(text, payload.get("parsed_data"), payload.get("page_count")))
            return

        if self.path == "/metrics":
            items = payload.get("items")
            if not isinstance(items, list):
                self._send_json(400, {"error": "Body must include 'items' list"})
                return
            k = int(payload.get("k", 5))
            threshold = float(payload.get("threshold", 1.0))
            self._send_json(200, compute_metrics(items, k=k, threshold=threshold))
            return

        self._send_json(404, {"error": "Not found"})


def create_server(host: str = "127.0.0.1", port: int = 8000) -> ThreadingHTTPServer:
    return ThreadingHTTPServer((host, port), ScoringHandler)


if __name__ == "__main__":
    host = os.environ.get("ML_SERVICE_HOST", "127.0.0.1")
    port = int(os.environ.get("ML_SERVICE_PORT", "8000"))
    server = create_server(host, port)
    print(f"✓ M5 ML scoring service running on http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping M5 ML scoring service...")
        server.server_close()
