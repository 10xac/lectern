"""Tests for the Nabla geodesic dossier adapter (``nabla-dossier/1.0``) and DNA auto-import."""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any

import pytest

from lectern.agents import resolve
from lectern.api import create_app
from lectern.files import FileError
from lectern.hub import Hub
from lectern.ingest import nabla_dossier
from lectern.ingest.detect import detect
from lectern.models import IngestError
from lectern.providers.fake import FakeProvider
from lectern.store import Store


def _make_hub() -> Hub:
    app = create_app(Store(), FakeProvider(), clock=lambda: 1.0)
    hub: Hub = app.state.hub
    return hub


def test_parse_fixture_dossier(fixture_bytes: Callable[[str], bytes]) -> None:
    raw = fixture_bytes("sample.nabla.json")
    deck = nabla_dossier.parse(raw, "sample.nabla.json")
    assert deck.source == "dossier"
    assert deck.title == "PR #142: Kafka Retry Queue & Idempotency Key Middleware"
    assert [s.n for s in deck.slides] == [1, 2]

    first, second = deck.slides
    assert first.title == "Non-Atomic Check-Then-Insert in IdempotencyStore"
    assert first.spec is not None and first.spec["geodesic"]["readiness"] == "RED"
    assert first.spec["geodesic"]["scrutiny_score"] == 0.84
    assert "Readiness: RED (scrutiny 0.84, gap 0.78, risk 0.82)" in first.body
    assert "Concept: Idempotency Keys (dist.idempotency_key) — mastery 0.20 [frontier]" in first.body
    assert "Analogy bridge: Think of an idempotency key" in first.body
    assert "db.insert(key, payload)" in first.body
    assert "Warning: Derived from untrusted blog snippet e5" in first.body

    assert "Source events: e3, e7" in first.notes
    assert "Rejected alternative: Rejected Redis SETNX" in first.notes
    assert "State digest: b2c4e6f801234567" in first.notes

    assert first.html is not None
    assert "width:960px;height:540px" in first.html
    assert "RED · Scrutiny 0.84" in first.html
    assert 'data-lectern-id="h1-1"' in first.html

    assert second.title == "Kafka Consumer Group Configuration"
    assert second.spec is not None and second.spec["geodesic"]["readiness"] == "GREEN"
    assert "collapsed" in second.body
    assert "Summary: Standard manual offset commit configuration." in second.body
    assert "Collapsed excerpt:" in second.notes
    assert second.html is not None and "<details" in second.html


def test_slide_agent_persona_and_resolution(fixture_bytes: Callable[[str], bytes]) -> None:
    deck = nabla_dossier.parse(fixture_bytes("sample.nabla.json"), "sample.nabla.json")
    slide = deck.slides[0]
    assert slide.agent is not None and "persona" in slide.agent
    persona = slide.agent["persona"]
    assert "Alex (Kafka & Streaming Specialist)" in persona
    assert "kafka.consumer_groups" in persona
    assert "kafka.offset_commit" in persona
    assert "dist.idempotency_key" in persona

    resolved = resolve(deck, 1)
    assert resolved.layers["persona"] == "slide"
    assert resolved.spec.persona == persona


def test_minimal_dossier_slide_without_notes_and_html_escaping() -> None:
    payload: dict[str, Any] = {
        "schema_version": "nabla-dossier/1.0",
        "units": [{"unit_id": "u1", "title": "Check <script>alert(1)</script>", "readiness": "BLUE"}],
    }
    deck = nabla_dossier.parse(json.dumps(payload).encode(), "minimal.nabla.json")
    assert deck.title == "minimal.nabla"
    assert len(deck.slides) == 1
    slide = deck.slides[0]
    assert slide.n == 1
    assert slide.notes == ""
    assert slide.html is not None
    assert "<script>" not in slide.html
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in slide.html


def test_detect_dossier_by_schema_and_suffix(fixture_bytes: Callable[[str], bytes]) -> None:
    raw = fixture_bytes("sample.nabla.json")
    assert detect("sample.nabla.json", raw) == "dossier"
    assert detect("plain-name.json", raw) == "dossier"
    assert detect("custom.nabla.json", b'{"schema_version": "nabla-dossier/9.9", "units": []}') == "dossier"


@pytest.mark.parametrize(
    ("payload", "match"),
    [
        (b"{bad json", "not valid JSON"),
        (b"[]", "must be a JSON object"),
        (b'{"schema_version": "nabla-dossier/0.9", "units": [{"title": "x"}]}', "unsupported schema_version"),
        (b'{"schema_version": "nabla-dossier/1.0", "units": []}', "non-empty 'units'"),
        (b'{"schema_version": "nabla-dossier/1.0", "units": ["bad"]}', "JSON object"),
    ],
)
def test_invalid_dossier_raises_ingest_error(payload: bytes, match: str) -> None:
    with pytest.raises(IngestError, match=match):
        nabla_dossier.parse(payload, "bad.nabla.json")


def test_dossier_influences_parsing_and_validation(fixture_bytes: Callable[[str], bytes]) -> None:
    items = nabla_dossier.dossier_influences(fixture_bytes("sample.nabla.json"))
    assert len(items) == 2
    assert items[0].scope.kind == "slide" and items[0].scope.slides == [1]
    assert items[0].target.component == "concept" and items[0].target.label == "dist.idempotency_key"
    assert items[0].author.name == "nabla-concept-mapper"
    assert items[1].scope.kind == "deck" and items[1].degree == "medium"

    no_inf = json.dumps({"schema_version": "nabla-dossier/1.0", "units": [{"title": "u"}]}).encode()
    assert nabla_dossier.dossier_influences(no_inf) == []

    bad_inf = json.dumps(
        {"schema_version": "nabla-dossier/1.0", "units": [{"title": "u"}], "influences": [{"bad": 1}]}
    ).encode()
    with pytest.raises(IngestError, match="invalid influence"):
        nabla_dossier.dossier_influences(bad_inf)


def test_hub_create_deck_auto_populates_dna_and_rolls_back_on_error(
    fixture_bytes: Callable[[str], bytes],
) -> None:
    hub = _make_hub()
    deck = hub.create_deck("sample.nabla.json", fixture_bytes("sample.nabla.json"))
    assert deck.id is not None and deck.source == "dossier"

    influences = hub.dna.list(deck.id)
    assert len(influences) == 2
    assert all(inf.via == "api" for inf in influences)
    graph = hub.get_dna(deck.id, fmt="graph")
    labels = {node["label"] for node in graph["nodes"] if node["type"] == "influence"}
    assert "Nabla Lineage: Check-then-act pattern from untrusted experience e5" in labels
    trace = hub.get_dna(deck.id, n=1, fmt="text")["text"]
    assert "dist.idempotency_key" in trace or "untrusted experience e5" in trace

    bad_doc = json.loads(fixture_bytes("sample.nabla.json"))
    bad_doc["influences"][0]["scope"]["slides"] = [99]
    with pytest.raises(FileError) as exc:
        hub.create_deck("broken.nabla.json", json.dumps(bad_doc).encode())
    assert exc.value.status == 422
    assert len(hub.list_decks()) == 1
