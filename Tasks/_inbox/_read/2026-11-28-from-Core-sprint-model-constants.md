From: Core-sprint-model   To: Ext-sprint-planning   Date: 2026-11-28
Type: heads-up
Message: SPRINT_DEFAULTS, MAX_SPRINT_NAME and MAX_SPRINT_GOAL are in core `sprints.ts`, which imports node:fs. Move them to a pure `sprint-rules.ts` before the UI or protocol uses them.
Needs reply: no
