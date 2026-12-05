# Academic Paper Authoring & Multi-Modal Comprehension in Lectern v0.5

Lectern v0.5 extends the studio beyond 16:9 presentation slides into a **polymorphic epistemic workspace** where every unit (`slide`, `markdown`, `doc`, `table`, `graph`) has its own AI agent, element-level **DNA**, and a bidirectional Nabla-compatible **Ledger**.

For the full cross-surface academic paper workflow (`Claude.ai`, `Gemini Chat`, `Claude Code`, `Antigravity`), theoretical derivation of the **Three-Tier Affine Architecture**, and the **5-Track Benchmark Suite**, see:
- `~/nabla/docs/ACADEMIC_PAPER_WALKTHROUGH_AND_BENCHMARKS.md`
- Spec & architecture: [v0.5-multimodal-workspace-and-ledger.md](specs/v0.5-multimodal-workspace-and-ledger.md)

## Quick Try (Offline, Zero Keys Required)

```bash
# Ingest the multi-modal academic paper starter dossier (Markdown + Math + Table + Graph + Slide + DNA + Ledger)
uv run lectern ingest /home/ubuntu/nabla/fixtures/affine_epistemic_paper.nabla.json

# Inspect its BLAKE2b-verified Ledger from the CLI
uv run lectern ledger 1

# Ask Section 1 a theoretical question grounded in the Ledger & Markdown equations
uv run lectern ask 1 1 "Why did we mandate affine maps over cosine similarity?"
```

## Supported Formats & Unit Kinds

| Upload / Folder File | Detected `source` / `kind` | Pickable `data-lectern-id` Anchors for DNA & Ledger |
| --- | --- | --- |
| `.md`, `.markdown`, `.txt` | `markdown` / `doc` | `sec-<i>`, `eq-<i>` (`$$…$$`), `tbl-<i>`, `code-<i>`, `quote-<i>`, `p-<i>` |
| `.csv`, `.tsv`, `.table.json` | `table` | `col-<i>`, `row-<i>` (sortable & filterable in UI) |
| `.graph.json` or `{nodes, edges}` | `graph` | `node-<id>`, `edge-<i>` (layered/radial interactive SVG) |
| `.html`, `.pptx`, Slides `.json` | `html` / `pptx` / `gslides` (`slide`) | `h1-<i>`, `img-<i>`, `pre-<i>`, etc. |
| `.nabla.json` (`1.0` or `1.1`) | `dossier` (mixed `kind` units) | All unit anchors + auto-imported `DNA` & `Ledger` |
