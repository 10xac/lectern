"""DDL schema and sort clauses for ``CatalogService``."""

from __future__ import annotations

CATALOG_SCHEMA = """
CREATE TABLE IF NOT EXISTS deck_catalog (
  deck_id INTEGER PRIMARY KEY REFERENCES decks(id),
  category TEXT NOT NULL DEFAULT 'Presentations & Briefs',
  topics_json TEXT NOT NULL DEFAULT '[]',
  summary TEXT NOT NULL DEFAULT '',
  pinned INTEGER NOT NULL DEFAULT 0,
  lifecycle TEXT NOT NULL DEFAULT 'active',
  formats_json TEXT NOT NULL DEFAULT '[]',
  readiness_json TEXT NOT NULL DEFAULT '{}',
  mastery_pct REAL NOT NULL DEFAULT 0,
  slide_count INTEGER NOT NULL DEFAULT 0,
  view_count INTEGER NOT NULL DEFAULT 0,
  study_seconds REAL NOT NULL DEFAULT 0,
  edit_count INTEGER NOT NULL DEFAULT 0,
  category_locked INTEGER NOT NULL DEFAULT 0,
  created_at REAL NOT NULL,
  updated_at REAL NOT NULL,
  last_viewed_at REAL,
  reanalyzed_at REAL
);
CREATE TABLE IF NOT EXISTS unit_index (
  deck_id INTEGER NOT NULL REFERENCES decks(id),
  slide_n INTEGER NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  search_text TEXT NOT NULL,
  formats_json TEXT NOT NULL DEFAULT '[]',
  readiness TEXT,
  scrutiny_score REAL,
  embed_model TEXT NOT NULL DEFAULT '',
  vec_json TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (deck_id, slide_n)
);
CREATE TABLE IF NOT EXISTS slide_revisions (
  id INTEGER PRIMARY KEY,
  deck_id INTEGER NOT NULL REFERENCES decks(id),
  slide_n INTEGER NOT NULL,
  action TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'slide',
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  spec_json TEXT,
  created_at REAL NOT NULL
);
"""

SORT_CLAUSES = {
    "recent": "COALESCE(c.last_viewed_at, c.updated_at) DESC, d.id DESC",
    "updated": "c.updated_at DESC, d.id DESC",
    "created": "c.created_at DESC, d.id DESC",
    "views": "c.view_count DESC, c.study_seconds DESC, d.id DESC",
    "edits": "c.edit_count DESC, c.updated_at DESC, d.id DESC",
    "mastery": "c.mastery_pct DESC, d.id DESC",
    "title": "LOWER(d.title) ASC, d.id DESC",
}
