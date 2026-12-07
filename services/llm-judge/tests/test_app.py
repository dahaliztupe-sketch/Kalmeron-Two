"""The judge sidecar starts and answers, not just its rubric table.

Nothing imported the FastAPI app, so a dependency upgrade could break the import
or a route and every test would stay green. This imports the app and sends real
requests, in stub mode so no key is needed.
"""

from __future__ import annotations

import sys
from pathlib import Path

# Not a package: main.py imports `judges` as a top-level module.
SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(SERVICE_DIR))

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402


client = TestClient(main.app)


def test_the_app_imports() -> None:
    assert main.app is not None


def test_health_answers() -> None:
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["ok"] is True
    assert body["service"] == "llm-judge"


def test_rubrics_answers() -> None:
    res = client.get("/rubrics")
    assert res.status_code == 200
    assert isinstance(res.json().get("rubrics"), list)


def test_an_unknown_rubric_is_refused_by_the_route() -> None:
    res = client.post("/judge", json={"question": "q", "answer": "a", "rubric": "no-such-rubric"})
    assert res.status_code == 400
