From: Core-sprint-model   To: Core-sprint-ops   Date: 2026-11-28
Type: heads-up
Message: `readSprints` returns {list, skipped}. For the next id scan file names in `_sprints/`, create with `wx`, refuse if `_sprints` is not a real folder or a sprint file was skipped. Refuse a close when `doneColumns` is empty.
`editHeaderField` cannot clear a `sprint:` set only in frontmatter (taskedit.ts); handle it before "back to backlog".
Needs reply: no
