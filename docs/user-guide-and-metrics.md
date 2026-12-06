# Lectern User Guide, Epistemic Metrics & Workspace Reference

Welcome to **Lectern** — a multimodal comprehension, presentation, and epistemic verification studio coupled with **Nabla**. Every unit in Lectern (slides, LaTeX Markdown papers, data tables, sheaf/concept graphs, figures, and videos) has its own grounded agent, conceptual **DNA** provenance graph, and cryptographic **Ledger**.

> [!TIP]
> Hover or click any **`ⓘ`** icon or colored badge anywhere in Lectern for an instant breakdown of its score, formula, and meaning, or click **Guide** in the top bar for a quick side-by-side cheat sheet.

---

## 1. Geodesic Readiness Colors & Scrutiny Score

When a Nabla geodesic dossier or multimodal paper workspace is imported into Lectern, each unit can carry a **Geodesic Readiness Badge** such as:

`RED · High Scrutiny · Scrutiny 0.86`

> [!IMPORTANT]
> **`RED` does NOT mean an error or failure.** In Nabla + Lectern's comprehension-debt model, **`RED` highlights where your attention has the highest epistemic leverage** — novel proofs, unverified assumptions, or high-impact architectural cuts you have not yet personally assimilated.

### Readiness Color Tiers

| Badge | Label | Typical Scrutiny | What It Means & What To Do |
| :--- | :--- | :--- | :--- |
| **RED** | **High Scrutiny** | `0.70 – 1.00` | **Inspect first.** Contains novel formal claims, unverified AI derivations, or high-impact structural cuts with high comprehension debt. Ask the unit's agent to unpack steps or verify against primary sources. |
| **AMBER** | **Bridge Frontier** | `0.45 – 0.69` | **Active learning bridge.** Connects concepts you already know to unfamiliar abstractions. Ideal next step on your comprehension geodesic. |
| **BLUE** | **Context & Method** | `0.20 – 0.44` | **Supporting methodology, empirical tables, or background framing.** Useful reference context with moderate scrutiny priority. |
| **GREEN** | **Assimilated** | `0.00 – 0.19` | **Mastered / verified.** Either already anchored in your Psychic Concept Twin or explicitly marked `mastered` / `accepted` in the workspace Ledger. |

### Numbers Inside a Readiness Badge

Given subscriber $u$'s affine epistemic projection $y_u = A_u x + b_u$:

$$
\text{Scrutiny}(u, x) = \mathrm{clip}_{[0,1]}\!\left(w_{\text{gap}} \cdot \Delta_{\text{epistemic}}(u, x) + w_{\text{risk}} \cdot R_{\nabla}(x)\right)
$$

- **Scrutiny `0.00 – 1.00` (e.g. `Scrutiny 0.86`):** Composite priority score (`0.00` = no human review needed, `1.00` = maximum human scrutiny needed). The mini progress bar inside the badge visualizes this percentage (`86%`).
- **Epistemic Gap (`epistemic_gap`):** Distance between the unit's required concepts/altitude and your currently mastered anchors $K_u$.
- **Nabla Risk (`nabla_risk`):** Structural downstream impact or sheaf inconsistency $E_{\text{sheaf}}(x)$ if this unit contains a flawed assumption.
- **Mastery % (Library Cards & Table):** Percentage of units in a workspace that are `GREEN` or have an assimilated verdict recorded in the Ledger.

---

## 2. Ask Panel: Evidence Fusion & Confidence Chips

When you ask a question in **Ask slide $n$** or **Ask the deck**, Lectern triages the question (`System 1`), dispatches parallel researchers, and fuses their evidence mathematically before answering.

Each answer displays **Confidence Chips**:

1. **Verdict Chip (`answer` | `qualify` | `ask` | `abstain`):**
   - `answer` (green): High-confidence grounded answer.
   - `qualify` (amber): Answered with explicit caveats or partial source conflict.
   - `ask` (blue): Asks a clarifying question when the prompt is ambiguous.
   - `abstain` (gray): Refuses to guess when evidence is insufficient.
2. **`fused 88%` (`P(best)` · `Z` · `κ`):**
   - **`P(best)` (`fused %`):** Posterior probability of the leading answer hypothesis after combining all active sources.
   - **`κ` (Conflict Mass, `0–1`):** Dempster–Shafer disagreement between sources (e.g. if web search contradicts a slide). High `κ` triggers qualification rather than blind averaging.
   - **`Z` (Normalization):** Total non-conflicting evidence mass supporting normalization.
3. **Researcher Source Chips (`deck`, `memory`, `web`, `model`):**
   - **`deck` (`K`):** Grounded directly in this workspace's units, equations, tables, and uploaded attachments (highest authority).
   - **`memory` (`M`):** Prior verified Q&A in this workspace (capped below primary deck sources so old answers never overrule updated slides).
   - **`web` (`W`):** External live literature/web search (when `EXA_API_KEY` is enabled).
   - **`model` (`P`):** Parametric model knowledge.
   - Hovering a source chip shows **`r` (reliability, `0–1`)** and **`g` (guessing baseline, `0–1`)**; the displayed percentage is effective informative weight $r(1 - g)$.

---

## 3. DNA Tab: Conceptual Provenance & Influence Graph

The **DNA** tab maps *why* a unit exists and what shaped it:

- **Influence Degrees:**
  - **High (`high`):** Core theorem, dataset, paper, or Nabla event that directly determines a claim.
  - **Medium (`medium`):** Supporting method, comparison baseline, or design constraint.
  - **Background (`background`):** General framing or terminology inspiration.
- **Element-Level Anchors:** Click **Influence** → **Pick on unit** to bind an influence to a specific equation `(eq-1)`, callout, table row, or graph node.
- **Staleness Detection:** Because Lectern hashes referenced files in `/blobs`, if an underlying dataset or paper changes on disk, DNA flags affected slides so nothing silently drifts.

---

## 4. Ledger Tab: Epistemic Cuts, Altitudes & Nabla Sync

The **Ledger** tab maintains an append-only, SHA-256 hash-chained log of social and psychic epistemic operations:

- **`Chain verified · N`:** Confirms every event's SHA-256 `prev_hash → hash` link is intact.
- **Declared Modes (Luhmannian Attribution):**
  - **`action`:** Deliberate intervention, decision cut, or authored verdict attributed to the system/participant.
  - **`experience`:** Observation of external facts, literature constraints, or world states taken as given.
- **Verdict Statuses:**
  - **`accepted`:** Claim or design cut reviewed and accepted as sound.
  - **`mastered`:** Concept personally understood by the reader — updates workspace **Mastery %** and syncs back to your Nabla Psychic Concept Twin.
  - **`bridge_needed`:** Flags a comprehension gap so Nabla's Socratic Tutor can generate targeted bridge explanations.
  - **`rejected`:** Refutes a claim or marks an assumption invalid.
- **Abstraction Altitudes (`L3 – L0`):**
  - **`L3` (Formal):** Equations, axioms, category/sheaf invariants ($y_u = A_u x + b_u$).
  - **`L2` (Architectural):** System boundaries, dataflow contracts, coupled loops.
  - **`L1` (Procedural):** Algorithms, step-by-step workflows, verification protocols.
  - **`L0` (Operational):** Concrete code, SQL rows, CLI commands, and runtime metrics.

---

## 5. Workspace Library Navigator & Hybrid `pgvector` Search

Designed for hundreds or thousands of decks and papers:

- **Search Scopes:**
  - **`Scope: Workspaces`:** Fast faceted filtering across workspace titles, categories, `#topics`, and summaries.
  - **`Scope: All Units (RRF)`:** Deep **Reciprocal Rank Fusion (RRF)** combining PostgreSQL `pgvector` HNSW semantic vector similarity with lexical **BM25** keyword/LaTeX matching across individual slides, equations, tables, and media captions.
- **Views, Edits & Lifecycle:**
  - **`Views` / `Edits`:** Tracks how often a workspace (including public shared links) is viewed, total active study time, and full unit-by-unit **Revision History** (with 1-click **Restore** inside **Stats & History**).
  - **Bulk Management:** Select multiple workspaces in Card or Table view to **Pin**, **Archive**, **Move to Trash / Prune**, **Recategorize**, **Relabel `#topics`**, or run **AI Metadata Reanalysis**.
