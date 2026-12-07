# Changelog

## [0.5.0](https://github.com/10xac/lectern/compare/v0.4.1...v0.5.0) (2026-12-07)


### Features

* **deck:** wrap long slide titles and add draggable resizable split for slide and DNA/Ask panel ([6e3f3d2](https://github.com/10xac/lectern/commit/6e3f3d2db5e9ebe9e488b188185b820e619f87b9))
* **dna:** upgrade DNA graph to modern light-mode interactive connected-ideas viewer ([0e97455](https://github.com/10xac/lectern/commit/0e974556671122d86870185d095768ad9a303a47))
* **docs:** add mounted /docs library, scrutiny/fusion tooltips, HelpDrawer & O(1) public telemetry ([11302eb](https://github.com/10xac/lectern/commit/11302eb0e48492445bb07832144b46066fae3de8))
* **dossier:** add Nabla geodesic dossier adapter and DNA auto-import ([bb28ca6](https://github.com/10xac/lectern/commit/bb28ca603756a4080edb47272e11f0b7fe5d5f6c))
* **v0.5:** add multimodal workspace units (markdown, doc, table, graph) and bidirectional Nabla ledger ([b8af58f](https://github.com/10xac/lectern/commit/b8af58fe4c74bdc08b15f9bca906c5cafdf3c8d8))
* **v0.6:** add PgStore + pgvector RRF search, KaTeX math, readiness colors, media & 10k-deck navigator ([70cf04d](https://github.com/10xac/lectern/commit/70cf04dee4e9cb22179f0a9bbba40d44dfcb56f8))


### Bug Fixes

* **migrate_pg:** handle keyless append tables (ledger_links, influence_history) cleanly ([dc8ef0a](https://github.com/10xac/lectern/commit/dc8ef0a183f42ea0b13a0ed21ea9722130527346))
* **pg_store:** escape literal percent signs in SQL before translating qmark placeholders ([e14f822](https://github.com/10xac/lectern/commit/e14f822cd88dddb09b6471e1296393333113df1e))
* **pg,mobile:** translate ORDER BY rowid to ctid for Ask, coerce legacy slide.agent & add mobile workspace chat UI ([5b376a2](https://github.com/10xac/lectern/commit/5b376a2b0630b4224a00f93e3de08f4860480edc))
