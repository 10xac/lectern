"""Tests for v0.5 Bidirectional Nabla-Compatible Ledger, Ask/DNA citations, MCP and sync."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Mapping
from typing import Any

from fastapi.testclient import TestClient
from mcp import Client

from lectern.api import create_app
from lectern.providers.fake import FakeProvider
from lectern.store import Store


class FakeSyncHttp:
    """Captures outbound sync calls to Nabla without touching the network."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, dict[str, Any], dict[str, str]]] = []

    def post_json(
        self, url: str, body: Mapping[str, Any], headers: Mapping[str, str], timeout: float
    ) -> dict[str, Any]:
        self.calls.append((url, dict(body), dict(headers)))
        return {"accepted": 2, "stream": "scope:personal:u_1/paper"}

    def get_text(self, url: str, timeout: float) -> str:
        return ""


DOSSIER_WITH_LEDGER: dict[str, Any] = {
    "schema_version": "nabla-dossier/1.1",
    "title": "Affine Social & Psychic Paper",
    "nabla_stream": "scope:personal:u_1/paper",
    "state_digest": "f00dbabe1234",
    "sync_url": "https://dev-nabla.10academy.org/api/lectern/verdicts",
    "units": [
        {
            "unit_id": "u1",
            "order": 1,
            "kind": "markdown",
            "title": "Section 1: Affine Sheaf & Psychic Projection",
            "readiness": "RED",
            "scrutiny_score": 0.86,
            "body_markdown": "## Section 1\n\n$$y_u = A_u x + b_u$$",
        }
    ],
    "influences": [
        {
            "scope": {"kind": "slide", "slides": [1]},
            "target": {"component": "element", "element_id": "eq-1", "label": "affine map"},
            "kind": "reasoning",
            "degree": "high",
            "title": "Grounded in Luhmann cut e_arch_1",
            "body": "Links affine translation b_u to two-sided preference cuts.",
            "refs": [{"type": "ledger", "event_id": "e_arch_1", "label": "Architect decision"}],
            "author": {"type": "ai", "name": "nabla-projector", "tool": "nabla", "model": "v2.2"},
        }
    ],
    "ledger": [
        {
            "event_id": "e_web_5",
            "hlc": "2026-12-05T01:00:00Z#0",
            "emitter_id": "web-fetch",
            "emitter_class": "substrate",
            "channel": "web-fetch",
            "declared_mode": "experience",
            "payload_type": "tool_result",
            "title": "External arXiv snippet on sheaf Laplacians",
            "summary": "Cellular sheaf coboundary measures local-to-global inconsistency.",
            "scope_slides": [1],
            "pointers": [{"rel": "in_context", "to": "e_arch_1"}],
        },
        {
            "event_id": "e_arch_1",
            "hlc": "2026-12-05T01:05:00Z#0",
            "emitter_id": "author:yabebal",
            "emitter_class": "participant",
            "channel": "user-chat",
            "declared_mode": "action",
            "payload_type": "decision",
            "title": "Adopt affine restriction maps over unstructured cosine similarity",
            "summary": (
                "Cosine similarity collapses two-sided Luhmannian preference"
                " translations b_u; mandate affine stalk maps."
            ),
            "scope_slides": [1],
            "element_id": "eq-1",
            "refs": [
                {
                    "ref_id": "e_arch_1#0",
                    "target_event": "e_web_5",
                    "ord": 1,
                    "taken_as": "evidence",
                    "acceptance": "accepted",
                    "cut_info": "Affine maps preserve convex combinations and translation offsets",
                    "cut_basis": "Mathematical necessity for two-sided preference cuts",
                }
            ],
        },
    ],
}


def test_dossier_auto_imports_ledger_and_dna_links_ledger_nodes() -> None:
    fake_http = FakeSyncHttp()
    with TestClient(create_app(Store(), FakeProvider(), clock=lambda: 1.0, http=fake_http)) as client:  # type: ignore[arg-type]
        resp = client.post(
            "/decks",
            files={
                "file": ("paper.nabla.json", json.dumps(DOSSIER_WITH_LEDGER).encode(), "application/json")
            },
        )
        assert resp.status_code == 201, resp.text
        deck_id = resp.json()["id"]

        # 1. Ledger events imported with chain verification
        led = client.get(f"/decks/{deck_id}/ledger").json()
        assert led["meta"]["nabla_stream"] == "scope:personal:u_1/paper"
        assert led["chain"]["valid"] is True
        assert led["chain"]["count"] == 2
        assert [e["event_id"] for e in led["events"]] == ["e_web_5", "e_arch_1"]

        # 2. DNA graph renders the linked ledger node (`ledger:e_arch_1`)
        dna_graph = client.get(f"/decks/{deck_id}/dna").json()
        node_ids = {n["id"] for n in dna_graph["nodes"]}
        assert "ledger:e_arch_1" in node_ids

        # 3. Ask researcher K retrieves and cites `ledger:e_arch_1`!
        job = client.post(
            f"/decks/{deck_id}/slides/1/ask?wait=true",
            json={"question": "Why did we reject cosine similarity in favor of affine stalk maps?"},
        ).json()
        assert job["status"] == "answered"
        cit_ids = [c["block_id"] for c in job["answer"]["citations"]]
        assert "ledger:e_arch_1" in cit_ids
        led_cit = next(c for c in job["answer"]["citations"] if c["block_id"] == "ledger:e_arch_1")
        assert led_cit["ledger"] == "e_arch_1"

        # 4. Feedback + explicit human comprehension verdict append hash-chained local events
        fb = client.post(f"/jobs/{job['id']}/feedback", json={"vote": "up"})
        assert fb.status_code == 200

        verdict = client.post(
            f"/decks/{deck_id}/ledger/verdicts",
            json={
                "status": "mastered",
                "title": "Verified affine translation b_u proof",
                "rationale": "Checked L3 algebraic invariance under basis change.",
                "slide": 1,
                "element_id": "eq-1",
                "concept_ids": ["affine.psychic_map", "sheaf.h1_obstruction"],
                "target_event_id": "e_arch_1",
                "altitude": "L3",
                "author": "yabebal@10academy.org",
            },
        )
        assert verdict.status_code == 201, verdict.text
        v_ev = verdict.json()
        assert v_ev["origin"] == "lectern"
        assert v_ev["refs"][0]["acceptance"] == "accepted"

        # Verify chain after local appends
        led2 = client.get(f"/decks/{deck_id}/ledger").json()
        assert led2["chain"]["valid"] is True
        assert led2["chain"]["local_count"] == 2  # job feedback + explicit verdict

        # 5. Export JSONL and sync local verdicts back to Nabla!
        exported = client.get(f"/decks/{deck_id}/ledger/export").text.strip().splitlines()
        assert len(exported) == 4

        synced = client.post(
            f"/decks/{deck_id}/ledger/sync",
            json={"token": "nabla_pat_demo"},
        )
        assert synced.status_code == 200, synced.text
        assert synced.json()["synced_count"] == 2
        assert len(fake_http.calls) == 1
        url, payload, headers = fake_http.calls[0]
        assert url == "https://dev-nabla.10academy.org/api/lectern/verdicts"
        assert headers["Authorization"] == "Bearer nabla_pat_demo"
        assert payload["nabla_stream"] == "scope:personal:u_1/paper"
        assert len(payload["events"]) == 2


def test_mcp_ledger_tools_parity() -> None:
    from lectern import mcp_server
    from lectern.api import build_hub

    hub = build_hub(Store(), FakeProvider(), clock=lambda: 1.0)
    deck = hub.create_deck("paper.md", b"# Affine Theory\n\n$$y = Ax + b$$")
    assert deck.id is not None
    server = mcp_server.build(hub)

    async def run() -> None:
        async with Client(server) as session:
            res = await session.call_tool(
                "record_ledger_verdict",
                {
                    "deck_id": deck.id,
                    "status": "accepted",
                    "title": "Confirm affine framing",
                    "rationale": "Matches Claude.ai derivation",
                    "slide": 1,
                    "concept_ids": ["affine.psychic_map"],
                },
            )
            assert not res.is_error
            got = await session.call_tool("get_ledger", {"deck_id": deck.id})
            assert not got.is_error
            assert "Confirm affine framing" in str(got.content)

    asyncio.run(run())
