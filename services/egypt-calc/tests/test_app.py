"""The sidecar actually starts and answers, not just its arithmetic.

The tax functions have unit tests; nothing imported the FastAPI app itself, so a
dependency upgrade could break the import or a route signature and every test
would stay green. This file imports the app and sends one real request.
"""

from __future__ import annotations

import sys
from pathlib import Path

# The service is not a package: the app imports `taxes` as a top-level module,
# so its own directory has to be on the path when pytest runs from the repo root.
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
    assert isinstance(res.json(), dict)


def test_income_tax_answers_a_real_request() -> None:
    res = client.post("/income-tax", json={"annual_gross": 600_000})
    assert res.status_code == 200
    body = res.json()
    assert isinstance(body, dict) and body, body
