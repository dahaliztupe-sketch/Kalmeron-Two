"""The embeddings worker starts and answers, without loading a model.

The app imports numpy, psutil, fastapi and pydantic at module level and loads
the embedding model lazily, so this proves the import and the routes without
downloading a model in CI.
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


def test_health_answers_before_the_model_is_loaded() -> None:
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["ok"] is True
    assert body["service"] == "embeddings-worker"
    # A cold worker says warming_up; either state is a live app.
    assert body["status"] in ("ok", "warming_up")


def test_the_batch_route_refuses_an_over_long_text() -> None:
    # The route validates before any model call: this is the signature a
    # version jump breaks first. /embed takes one text, /embed/batch a list.
    res = client.post("/embed/batch", json={"texts": ["x" * (main.MAX_TEXT_LEN + 1)]})
    assert res.status_code == 400
    assert "MAX_TEXT_LEN" in res.json()["detail"]


def test_the_single_route_refuses_an_over_long_text() -> None:
    # EmbedIn pins max_length, so pydantic refuses it before the handler runs.
    res = client.post("/embed", json={"text": "x" * (main.MAX_TEXT_LEN + 1)})
    assert res.status_code == 422


def test_fastembed_still_exposes_the_api_the_worker_calls() -> None:
    # الترقية إلى 0.9.1 (لإغلاق تنبيهات pillow) لا يفحصها استيراد التطبيق،
    # لأن fastembed يُستورد داخل الدالة. هذا الاختبار يقرأ الواجهة نفسها:
    # الاسم موجود، والبناء يقبل model_name، والتضمين دالة.
    import inspect

    import fastembed
    from fastembed import TextEmbedding

    assert hasattr(fastembed, "TextEmbedding")
    assert "model_name" in inspect.signature(TextEmbedding).parameters
    assert callable(getattr(TextEmbedding, "embed", None))
