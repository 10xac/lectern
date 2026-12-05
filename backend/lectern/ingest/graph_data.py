"""Graph data ingest (``.graph.json`` or ``{nodes, edges}`` JSON) → ``Deck``.

Supports Nabla Concept-Space graphs, Cellular Sheaf (H0/H1) graphs, Provenance graphs and general
knowledge networks. Produces ``Slide(kind="graph")`` units with normalized ``nodes`` and ``edges``,
searchable topological descriptions for BM25, and pickable ``node-<id>`` / ``edge-<i>`` anchors.
"""

from __future__ import annotations

import json
import re
from pathlib import PurePath
from typing import Any

from lectern.models import Deck, IngestError, Slide

SAFE_ID = re.compile(r"[^\w.-]+")


def _clean_eid(prefix: str, raw: str) -> str:
    slug = SAFE_ID.sub("_", raw.strip()).strip("_")[:160] or "item"
    return f"{prefix}-{slug}"


def build_graph_unit(n: int, raw_graph: dict[str, Any], fallback_title: str = "") -> Slide:
    """Normalize a ``{nodes, edges}`` dictionary into a ``Slide(kind='graph')``."""
    raw_nodes = raw_graph.get("nodes")
    raw_edges = raw_graph.get("edges") or raw_graph.get("links") or []
    if not isinstance(raw_nodes, list) or not raw_nodes:
        raise IngestError("graph must contain a non-empty 'nodes' list")
    if not isinstance(raw_edges, list):
        raise IngestError("graph 'edges' must be a list")

    nodes: list[dict[str, Any]] = []
    elements: list[dict[str, str]] = []
    body_lines: list[str] = []

    for idx, item in enumerate(raw_nodes, start=1):
        if not isinstance(item, dict):
            continue
        nid = str(item.get("id") or f"n{idx}").strip()
        label = str(item.get("label") or item.get("title") or nid).strip()
        ntype = str(item.get("type") or item.get("group") or item.get("domain") or "node").strip()
        node: dict[str, Any] = {"id": nid, "label": label, "type": ntype}
        metrics: list[str] = []
        for k in ("mastery", "delegated_exposure", "debt_gap", "scrutiny", "energy", "weight", "layer"):
            if isinstance(val := item.get(k), int | float):
                node[k] = val
                metrics.append(f"{k}={val:.2f}" if isinstance(val, float) else f"{k}={val}")
        if summary := str(item.get("summary") or item.get("body") or "").strip():
            node["summary"] = summary
        nodes.append(node)
        eid = _clean_eid("node", nid)
        elements.append({"id": eid, "tag": "node", "label": f"{label} ({ntype})"})
        detail = f" [{', '.join(metrics)}]" if metrics else ""
        extra = f" — {node['summary']}" if "summary" in node else ""
        body_lines.append(f"Node {label} ({nid}, {ntype}){detail}{extra}")

    edges: list[dict[str, Any]] = []
    for idx, item in enumerate(raw_edges, start=1):
        if not isinstance(item, dict):
            continue
        src = str(item.get("from") or item.get("source") or "").strip()
        dst = str(item.get("to") or item.get("target") or "").strip()
        if not src or not dst:
            continue
        etype = str(item.get("type") or item.get("rel") or "relates").strip()
        elabel = str(item.get("label") or etype).strip()
        edge: dict[str, Any] = {"from": src, "to": dst, "type": etype, "label": elabel}
        if isinstance(w := item.get("weight"), int | float):
            edge["weight"] = w
        edges.append(edge)
        elements.append({"id": f"edge-{idx}", "tag": "edge", "label": f"{src} -> {dst} ({elabel})"})
        body_lines.append(f"Edge: {src} --[{elabel}]--> {dst}")

    title = str(raw_graph.get("title") or fallback_title or f"Graph {n}").strip()
    stats = {"node_count": len(nodes), "edge_count": len(edges)}
    return Slide(
        n=n,
        kind="graph",
        title=title,
        body="\n".join(body_lines),
        notes=str(raw_graph.get("notes") or "").strip(),
        spec={"nodes": nodes, "edges": edges, "summary": stats, "elements": elements},
    )


def parse(data: bytes, name: str = "network.graph.json") -> Deck:
    """Parse a JSON graph or ``{graphs: [...]}`` bundle into a ``Deck`` of ``graph`` units."""
    try:
        doc = json.loads(data)
    except ValueError as exc:
        raise IngestError(f"{name}: not valid JSON") from exc
    if not isinstance(doc, dict):
        raise IngestError(f"{name}: graph JSON must be an object")
    stem = PurePath(name).stem.removesuffix(".graph")
    title = str(doc.get("title") or stem).strip() or stem
    if isinstance(doc.get("graphs"), list) and doc["graphs"]:
        slides = [
            build_graph_unit(i, g, f"{title} {i}")
            for i, g in enumerate(doc["graphs"], start=1)
            if isinstance(g, dict)
        ]
        if not slides:
            raise IngestError(f"{name}: 'graphs' contains no valid graph objects")
        return Deck(title=title, source="graph", slides=slides)
    return Deck(title=title, source="graph", slides=[build_graph_unit(1, doc, title)])
