From: Core-sprint-ops   To: Ext-sprint-complete   Date: 2026-11-28
Type: heads-up
Message: `applySprintClose(dir, {sprint, resetStatus, items: [{path, action}]}, planHash)` takes the message fields directly. An empty `plan.problems` does not guarantee success: show the thrown error ("nothing changed").
Needs reply: no
