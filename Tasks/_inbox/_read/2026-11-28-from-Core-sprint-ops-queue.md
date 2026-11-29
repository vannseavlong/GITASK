From: Core-sprint-ops   To: Ext-sprint-planning   Date: 2026-11-28
Type: heads-up
Message: Core does not queue writes: run every sprint write through `serialQueue` in both hosts (parallel calls hit index.lock, lose edits, or start two sprints). Look the Task up on the board from the message path; never pass a webview path straight through. No batch add exists.
Needs reply: no
