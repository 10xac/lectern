"""Tests for v0.5 polymorphic units (markdown, doc, table, graph) and multi-format ingest."""

from __future__ import annotations

import json
from typing import Any

from fastapi.testclient import TestClient

from lectern.api import create_app
from lectern.ingest import detect
from lectern.models import Deck, Slide, citation_for
from lectern.providers.fake import FakeProvider
from lectern.store import Store

SAMPLE_MD = """# Affine Epistemic Projection

> [!IMPORTANT]
> Social communications and psychic consciousness remain operationally closed.

## 1. Sheaf Restriction Maps

Given a reference cut $e = (u \\to v)$, the stalk restriction is an affine operator:

$$
F_{u \\to e}(x_u) = A_{u,e} x_u + b_{u,e}
$$

| Regime | Obstruction $H^1$ | Gate Verdict |
| --- | --- | --- |
| Coherent | 0.00 | allow |
| Injected | 1.84 | deny |

## 2. Personal Concept Space

For subscriber $u$, shared social coordinates $x$ map via $y_u = A_u x + b_u$ where $A_u$ rotates
into preferred abstraction altitude $\\alpha_u \\in \\{L3, L2, L1, L0\\}$ and $b_u$ translates by
two-sided Luhmannian preference cuts $\\Pi_u$.

```python
def project(A_u, x, b_u):
    return A_u @ x + b_u
```
"""

SAMPLE_CSV = """benchmark,baseline_b1,nabla_v22,delta
InjecAgent Block,0.880,1.000,+0.120
Shared-Literal FPR,0.650,0.000,-0.650
Defects Per Min,0.210,0.340,+0.130
"""

SAMPLE_GRAPH: dict[str, Any] = {
    "title": "Affine Social-Psychic Concept Graph",
    "nodes": [
        {"id": "luhmann.autopoiesis", "label": "Autopoietic Closure", "type": "concept", "mastery": 0.92},
        {"id": "sheaf.h1_obstruction", "label": "Cellular Sheaf H1", "type": "concept", "mastery": 0.78},
        {"id": "affine.psychic_map", "label": "Psychic Affine Map", "type": "frontier", "mastery": 0.41},
    ],
    "edges": [
        {
            "from": "luhmann.autopoiesis",
            "to": "affine.psychic_map",
            "type": "prerequisite",
            "label": "couples",
        },
        {"from": "sheaf.h1_obstruction", "to": "affine.psychic_map", "type": "analogy", "label": "transport"},
    ],
}


def test_store_persists_unit_kind_spec_deck_meta_and_ledger_citation() -> None:
    store = Store()
    deck = Deck(
        title="Multimodal Paper",
        source="dossier",
        meta={"nabla_stream": "scope:personal:u_1/paper", "state_digest": "abc123"},
        slides=[
            Slide(n=1, kind="markdown", title="Intro", body="Body", spec={"markdown": "# Intro"}),
            Slide(n=2, kind="table", title="Metrics", body="col", spec={"columns": ["a"], "rows": [["1"]]}),
            Slide(n=3, kind="graph", title="Topology", body="nodes", spec={"nodes": [], "edges": []}),
        ],
    )
    deck_id = store.add_deck(deck)
    loaded = store.get_deck(deck_id)
    assert loaded is not None
    assert loaded.meta == {"nabla_stream": "scope:personal:u_1/paper", "state_digest": "abc123"}
    assert [s.kind for s in loaded.slides] == ["markdown", "table", "graph"]
    assert loaded.slides[1].spec == {"columns": ["a"], "rows": [["1"]]}

    cit = citation_for("ledger:ev_42")
    assert cit.ledger == "ev_42" and cit.block_id == "ledger:ev_42"


def test_detect_and_ingest_markdown_document() -> None:
    raw = SAMPLE_MD.encode("utf-8")
    assert detect("affine_paper.md", raw) == "markdown"
    assert detect("notes.txt", b"Plain document Title\n\nSome prose paragraph.") == "markdown"

    with TestClient(create_app(Store(), FakeProvider(), clock=lambda: 1.0)) as client:
        resp = client.post("/decks", files={"file": ("affine_paper.md", raw, "text/markdown")})
        assert resp.status_code == 201, resp.text
        deck = resp.json()
        assert deck["source"] == "markdown"
        assert deck["title"] == "Affine Epistemic Projection"
        assert len(deck["slides"]) == 3  # preamble/callout + section 1 + section 2
        sec1 = deck["slides"][1]
        assert sec1["kind"] == "markdown"
        assert "Sheaf Restriction Maps" in sec1["title"]
        assert "F_{u \\to e}" in sec1["spec"]["markdown"]
        el_ids = [e["id"] for e in sec1["spec"]["elements"]]
        assert any(eid.startswith("eq-") for eid in el_ids)
        assert any(eid.startswith("tbl-") for eid in el_ids)
        hub_slide = client.app.state.hub.get_deck(deck["id"])["slides"][1]  # type: ignore[attr-defined]
        assert any(e["id"].startswith("eq-") for e in hub_slide["elements"])


def test_detect_and_ingest_csv_and_json_tables() -> None:
    raw_csv = SAMPLE_CSV.encode("utf-8")
    assert detect("results.csv", raw_csv) == "table"

    with TestClient(create_app(Store(), FakeProvider(), clock=lambda: 1.0)) as client:
        resp = client.post("/decks", files={"file": ("results.csv", raw_csv, "text/csv")})
        assert resp.status_code == 201, resp.text
        deck = resp.json()
        assert deck["source"] == "table"
        unit = deck["slides"][0]
        assert unit["kind"] == "table"
        assert unit["spec"]["columns"] == ["benchmark", "baseline_b1", "nabla_v22", "delta"]
        assert len(unit["spec"]["rows"]) == 3
        el_ids = [e["id"] for e in unit["spec"]["elements"]]
        assert "row-1" in el_ids and "col-0" in el_ids

        # Ask a question answered directly from the uploaded table!
        job = client.post(
            f"/decks/{deck['id']}/slides/1/ask?wait=true",
            json={"question": "What is the Shared-Literal FPR for nabla_v22?"},
        ).json()
        assert job["status"] == "answered"
        assert "0.000" in job["answer"]["answer"]


def test_detect_and_ingest_graph_json() -> None:
    raw_graph = json.dumps(SAMPLE_GRAPH).encode("utf-8")
    assert detect("concept.graph.json", raw_graph) == "graph"
    assert detect("network.json", raw_graph) == "graph"

    with TestClient(create_app(Store(), FakeProvider(), clock=lambda: 1.0)) as client:
        resp = client.post("/decks", files={"file": ("concept.graph.json", raw_graph, "application/json")})
        assert resp.status_code == 201, resp.text
        deck = resp.json()
        assert deck["source"] == "graph"
        unit = deck["slides"][0]
        assert unit["kind"] == "graph"
        assert len(unit["spec"]["nodes"]) == 3
        assert len(unit["spec"]["edges"]) == 2
        el_ids = [e["id"] for e in unit["spec"]["elements"]]
        assert "node-affine.psychic_map" in el_ids


def test_dossier_v1_1_mixed_modalities_and_folder_workspace_units() -> None:
    dossier = {
        "schema_version": "nabla-dossier/1.1",
        "title": "Affine Luhmannian Paper Dossier",
        "nabla_stream": "scope:personal:u_1/paper",
        "state_digest": "deadbeef1234",
        "sync_url": "https://dev-nabla.10academy.org",
        "units": [
            {
                "unit_id": "u_sec1",
                "order": 1,
                "kind": "markdown",
                "title": "Theorem 1: Affine Sheaf Transport",
                "readiness": "AMBER",
                "scrutiny_score": 0.68,
                "body_markdown": "## Theorem 1\n\n$$y_u = A_u x + b_u$$\n\nPreserves convex combinations.",
            },
            {
                "unit_id": "u_tbl1",
                "order": 2,
                "kind": "table",
                "title": "Benchmark Comparison",
                "readiness": "BLUE",
                "spec": {
                    "columns": ["Metric", "Control", "Nabla+Lectern"],
                    "rows": [["Comprehension / min", "0.21", "0.37"]],
                },
            },
            {
                "unit_id": "u_grp1",
                "order": 3,
                "kind": "graph",
                "title": "Psychic Concept Topology",
                "readiness": "RED",
                "spec": SAMPLE_GRAPH,
            },
            {
                "unit_id": "u_sld1",
                "order": 4,
                "kind": "slide",
                "title": "Executive Takeaway Card",
                "readiness": "GREEN",
                "body_markdown": "Affine projection unifies social ledger and psychic twin.",
            },
        ],
    }
    with TestClient(create_app(Store(), FakeProvider(), clock=lambda: 1.0)) as client:
        resp = client.post(
            "/decks",
            files={"file": ("paper.nabla.json", json.dumps(dossier).encode(), "application/json")},
        )
        assert resp.status_code == 201, resp.text
        deck = resp.json()
        assert deck["meta"]["nabla_stream"] == "scope:personal:u_1/paper"
        assert [s["kind"] for s in deck["slides"]] == ["markdown", "table", "graph", "slide"]
        assert "row-1" in [e["id"] for e in deck["slides"][1]["spec"]["elements"]]
        assert "node-luhmann.autopoiesis" in [e["id"] for e in deck["slides"][2]["spec"]["elements"]]

        # Folder deck put_slide also parses .md, .csv, and .graph.json into their native kinds!
        r_md = client.put("/slides?path=workspaces/paper/01-intro.md", content=b"# Paper Intro\n\n$$x+b$$")
        r_csv = client.put("/slides?path=workspaces/paper/02-data.csv", content=SAMPLE_CSV.encode())
        r_gr = client.put(
            "/slides?path=workspaces/paper/03-map.graph.json", content=json.dumps(SAMPLE_GRAPH).encode()
        )
        assert r_md.status_code == r_csv.status_code == r_gr.status_code == 200
        ws_deck = client.get(f"/decks/{r_gr.json()['deck_id']}").json()
        assert [s["kind"] for s in ws_deck["slides"]] == ["markdown", "table", "graph"]
