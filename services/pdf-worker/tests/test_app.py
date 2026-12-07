"""The PDF worker starts and answers, not just its Arabic helpers.

test_arabic_complex.py exercises the extraction pipeline; nothing imported the
FastAPI app itself. This does, so a dependency upgrade that breaks the import or
a route signature fails CI instead of the customer.
"""

from __future__ import annotations

import sys
from pathlib import Path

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
    assert body["service"] == "pdf-worker"


def test_extract_is_routed() -> None:
    # A route that exists but gets no file must answer, not 404: this is the
    # signature a version jump breaks first.
    res = client.post("/extract")
    assert res.status_code in (400, 422), res.status_code
