# Project config (`Tasks/gitask.json`)

One JSON file in the Tasks folder holds board settings. Code: `packages/core/src/config.ts`. Unknown keys are kept on every write. A missing or malformed file never throws on read; it yields defaults.

| Key | Meaning | Where documented |
|---|---|---|
| `columns.<folder>.color` | `#rrggbb` column colour | `config.ts` (`parseColors`, `setColumnColor`) |
| `people` | team members | `people.ts` |
| `github` | opt-in issue sync | [github.md](github.md) |
| `project` | title, subtitle, logo, header layout | below |
| `fields` | team-defined pick-lists such as Platform | [below](#fields) |
| `defaultView` | view the board opens on when the user has none remembered: `overview` `board` `list` `timeline` `sprint` | [below](#defaultview) |
| `sprint` | turns sprints on and sets how they work | [below](#sprint) |

## `project`

```json
{ "project": { "title": "Acme", "subtitle": "Roadmap", "logo": "assets/logo.png",
  "layout": { "align": "left", "size": "md", "logoPosition": "left" } } }
```

| Field | Rule | Default |
|---|---|---|
| `title` | text, trimmed, max 80 characters | none |
| `subtitle` | text, trimmed, max 160 characters | none |
| `logo` | path relative to `Tasks/`, see below | none |
| `layout.align` | `left` `center` `right` | `left` |
| `layout.size` | `sm` `md` `lg` | `md` |
| `layout.logoPosition` | `left` `top` `right` `hidden` | `left` |
| `cover` | `{ "type": "color", "value": "#rrggbb" }` or `{ "type": "image", "path": "cover-<16 hex>.<ext>", "position": "top" "center" "bottom" }`, see [Cover](#cover) | none |

**Reading** (`parseProject` for text, `readProject` for the folder, used by `loadBoard`): every field is checked alone, so one bad value falls back to its default or is dropped without affecting the others. Control characters, line breaks and bidi marks in text become spaces. `Board.project` is present only when a title, subtitle, valid logo or valid cover exists, so a board without the block looks as before. An old `layout.showTitle` key (the option was removed) is ignored on read, refused in a new `setProject` message, and dropped from the file the next time `setProject` rewrites the project block.

**Logo** (`isLogoPath` for syntax, `resolveLogo` for the disk). Accepted only when all hold:
- relative, `/` separated, no `..`, `.` or empty segment, no absolute path, drive letter, backslash, URL or control character, at most 255 characters;
- extension is `png`, `jpg`, `jpeg`, `webp`, `gif` or `svg` (so `gitask.json` and task files can never be a logo);
- a regular file (`assertRegularFile`: not a symlink, not behind a symlinked folder, real path inside `Tasks/`);
- not empty and at most 1 MiB.

Paths may contain spaces or non-ASCII characters, so a host must URL-encode them. A logo that fails is dropped (the rest of the project still shows). `Board.project.logo` is `{ path, mime, version }` (`version` is `<mtime ms>-<size>` of the file, so a host can refetch a logo replaced by hand under the same name); file bytes never travel in the board payload. A host turns `path` into a URL itself (webview URI in VS Code, a fixed route in `gitask serve`) and must re-run `resolveLogo` when serving, because the file can change after the board loads. SVG is allowed, but a host must show it only through `<img>`, never inline or in `<object>`/`<iframe>`, so scripts in it do not run. The hosts serve it through `readLogoBytes` (see [ui.md](ui.md) "Project logo"). `readLogoBytes` also checks after the open that the real path of the file (`realpath`) is inside the real Tasks folder and is the same device and inode as the handle it holds (`openedUnder`), which closes the window where a parent folder is swapped for a symlink between `resolveLogo` and the open (`O_NOFOLLOW` only covers the last path segment).

**Reports** (`loadReportHeader(dir)` in `report-render.ts`): re-reads the project and re-runs `resolveLogo` at report time, then opens the file with `O_NOFOLLOW`, re-checks size on the open handle and embeds the bytes as a `data:` URI (`renderHtml(report, header)`; the report CSP gets `img-src data:` only then). The logo appears only as `<img src="data:...">`, so SVG scripts do not run. A bad logo is dropped and the text header stays. `renderMarkdown(report, header)` starts with `# title` and the subtitle (no logo); CSV is unchanged. A `ReportRequest` may carry `includeHeader` (default on); the CLI report always includes the header when a project is set.

**Writing** (`setProject(dir, input, opts)`): `input` has `title`, `subtitle`, `logo` (`undefined` leaves a field, `null` clears it) and a partial `layout`. Everything is validated first and any problem throws with nothing written, including a logo that does not pass `resolveLogo` and unknown fields. Other keys and unknown keys inside `project` are kept; an empty block is removed. The file is committed by pathspec only (`Tasks/gitask.json`), and only if git already tracks it; the logo file is not committed by this call. A symlinked `gitask.json` is refused.

**Saving from the board** (`setProject` message, `saveProject(dir, fields, opts)` in `project-save.ts`; pure rules in `project-rules.ts`, shared with the UI): the "Customize header" dialog sends `title`, `subtitle`, a partial `layout` and `logo` (`null` removes it, `{ name, data }` uploads). `validateMessage` checks it in both hosts: unknown fields, wrong types, control characters, over-long text, bad layout values, a logo name that is not an allowed image extension (the name is never used as a path) and a `data` that is not base64 or is over 1 MiB all fail with nothing written. `saveProject` then checks the bytes (`checkLogoUpload`: size, and the content must match the type, so HTML named `.png` is refused; an SVG must pass the allow-list below) and stores them in `Tasks/` as `logo-<16 hex of sha256>.<ext>` (files from before the change carry 12 hex and are still recognised) with `O_EXCL | O_NOFOLLOW`, so it never overwrites a file or writes through a symlink (the same content again reuses the file). It then calls `setProject` with that name, which runs `resolveLogo` again. If anything fails, a file this call created is removed. The commit is `Tasks/gitask.json` plus that one logo file, by pathspec, and only when `gitask.json` is already tracked. When a logo is replaced or removed, the previous file is deleted in the same commit (`git rm`, then `gitask.json` plus the new logo plus that deletion, all by pathspec). It is deleted only when all hold: its path in the old config is a bare name in `Tasks/` that matches exactly `logo-<12 or 16 hex>.<png|jpg|webp|gif|svg>`; it is a plain file (never a symlink); its content hashes (sha256) to the hex in its name, so a hand-made file that merely looks like ours is kept; it is no longer the configured logo; and the commit runs (`gitask.json` tracked, commit not disabled) with the file tracked. Hand-named logos (`logo.png`, `assets/...`) are never touched. If the commit fails, the deleted file is put back and unstaged, like the config. `gitask serve` accepts a body up to about 1.4 MiB only for a request that carries `X-Gitask-Upload: logo` (token still required) and only for a `setProject` message; every other message keeps the 64 KiB cap.

### Cover

A banner for the project, shown on the Home page cards and the project switcher of `gitask open` ([serve.md](serve.md)). Stored in `Tasks/gitask.json` so the whole team sees it. Code: `config.ts` (`parseCover` through `parseProject`, `resolveCover`, `readCoverBytes`), `project-save.ts` (`saveCover`, `checkCoverUpload`), `project-rules.ts` (`validateCoverMessage`). It reuses the logo pipeline, with these differences:

- **Colour:** `#rrggbb` (`isColor`), stored lower-case. Anything else is refused on write and dropped on read.
- **Image types:** `png`, `jpg`, `jpeg` and `webp` only. No SVG (it can carry markup) and no GIF. Same 1 MiB cap. An uploaded file is checked by content (signature), so HTML or SVG named `.png` is refused.
- **Stored name:** `cover-<16 hex of sha256>.<ext>` in `Tasks/`, written with `O_EXCL | O_NOFOLLOW`; the same bytes again reuse the file. A hand-named image path (`assets/banner.png`) is accepted on read under the logo's path rules, and is never deleted by us.
- **Read:** `readProject` runs `resolveCover` (regular file, no symlink, real path inside `Tasks/`, non-empty, at most 1 MiB); a cover that fails is dropped and the rest of `project` stays. `Board.project.cover` is `{ type: "color", value }` or `{ type: "image", path, position, mime, version }`; bytes never travel in the board payload. `readCoverBytes(dir)` serves them (no path argument; re-validates, `O_NOFOLLOW`, real path and inode check like `readLogoBytes`). A host shows the image only through `<img>` or CSS `background-image` from its own URL. `position` defaults to `center`.
- **Write** (`setCover` message, `saveCover(dir, cover | null, opts)`): `{type:"color", value}`, `{type:"image", name, data, position?}` (base64 upload), `{type:"image", position}` (moves the current image; refused when there is none) or `null` (removes). `validateMessage` rejects unknown fields, a bad colour or position, a file name with a path or an extension other than png, jpg, jpeg or webp, and base64 over 1 MiB, in both hosts; the host answers `coverSaved { ok, error? }`. `gitask.json` plus the new image are committed by pathspec only, and only when `gitask.json` is tracked. A replaced or removed generated cover is deleted in the same commit only when its path is exactly `cover-<16 hex>.<png|jpg|webp>`, it is a plain file whose sha256 starts with that hex, it is tracked, and neither the new cover nor the logo names it. If saving fails the config is restored, a file this call created is removed and a deleted one is put back.
- A colour override that stays on one machine (not committed) is kept by `gitask open` in `~/.gitask/projects.json`, not here ([serve.md](serve.md)).

**SVG allow-list** (`isPlainSvg` in `svg-check.ts`, no dependency): the file must be strict UTF-8 and one well-formed `<svg>` tree. Elements are limited to shapes, `g`, `defs`, `symbol`, `use`, `text`/`tspan`, `title`, `desc`, `style`, gradients, `stop`, `clipPath`, `mask`, `pattern`, `marker`, `filter` and common `fe*` primitives; attributes to a fixed list of geometry and presentation names. `href`/`xlink:href` may only be `#fragment`; `url(...)` in any value or CSS must be `#fragment`; no `<image>`, `<a>`, `<script>`, `<foreignObject>`, animation elements, event handlers, namespaced extensions (`inkscape:`, `sodipodi:`: export as "plain SVG"), DOCTYPE, entities, CDATA, processing instructions (except the XML declaration), character references or CSS escapes and `@import`. Anything the scanner does not recognise is refused, so an unusual form cannot slip past. This lowers what is committed to the repo; it is still not a sanitiser for inline use, and the logo is shown only through `<img>` with a sandbox CSP.

## `defaultView`

```json
{ "defaultView": "board" }
```

**Reading** (`parseDefaultView` for text, `readDefaultView` for the folder): the value must be exactly one of `BOARD_VIEWS` (`overview`, `board`, `list`, `timeline`, `sprint`, kept equal to the UI registry by a test; `sprint` falls back to Overview while sprints are off); missing, unknown, wrong type, malformed or symlinked file means `overview`. Nothing writes it; edit the file by hand. **Use:** a remembered view always wins. VS Code reads it when the panel opens and the workspace has no remembered view (`gitask.lastView`); `gitask serve` reads it for every page load and puts it in `data-initial-view`, and the browser's remembered tab (`gitask.ui` in localStorage) still wins over it.

## `fields`

```json
{ "fields": [ { "key": "platform", "label": "Platform", "multi": true,
  "values": [ { "id": "admin-portal", "label": "Admin Portal", "color": "#3794ff" },
              { "id": "app", "label": "App" }, { "id": "landing-page", "label": "Landing Page" } ] } ] }
```

| Field | Rule | Default |
|---|---|---|
| `key` | `^[a-z][a-z0-9-]{0,23}$`, unique, not a header key a task already uses (`RESERVED_FIELD_KEYS`) | entry dropped |
| `label` | text, cleaned like project text, max 40 characters | the `key` |
| `multi` | `true` allows several values on one task | `false` |
| `values[].id` | `^[a-z0-9][a-z0-9-]{0,31}$`, unique in the field | value dropped |
| `values[].label` | text, max 40 characters | the `id` |
| `values[].color` | `#rrggbb`, stored lower-case | none |

At most 8 fields and 30 values per field; the rest are ignored. **Reading** (`parseFields` for text, `readFields` for the folder, used by `loadBoard`): every entry and every value is checked alone, so one bad one is dropped without affecting the others; a field left with no valid value is dropped. A missing, malformed or symlinked file yields none. `Board.config` is present only when at least one field is configured, so a board without the block looks as before. Writing the block from the board is not built yet; edit the file by hand.

**Values in task files.** A task holds values in its header, `- **Platform:** app, admin-portal` (the key with a capital first letter; the parser lower-cases it; ids separated by commas, semicolons or spaces; text that is not an id is ignored). A sub-task holds them as trailing tokens under `## Sub-tasks`: `- [ ] Build login @longcelot #backend #platform:app`. `#key:id` is a field token only when `key` is a valid field key and `id` a valid value id (`splitTokens` in `parse.ts`, no config needed); `#lane` and `@person` work as before, and a look-alike such as `#Platform:App` stays text. The parse does not look at the config, so an older sub-task that ends in `#word:word` (for example `Fix bug #area:core`) now shows `Fix bug` with a value `area:core`; the line in the file is unchanged. `loadBoard` sets `Task.values` for the configured keys only; `Subtask.values` is whatever the line says. An id not in the config is kept as written and never rewritten.

**Writing** (`setTaskField`, `setSubtaskField` in `field-values.ts` / `subtasks.ts`): they take the `FieldDef`, so unknown ids, duplicates and several values on a single-value field throw with nothing written. Only that header line or sub-task line changes, `@person`/`#lane` are kept, a file changed since it was read is refused, a header line whose text is not made of value ids (`App, Admin Portal`) is refused instead of overwritten, and the commit is that task file by pathspec when it is tracked. `addSubtask` accepts `values` too; `editSubtask` refuses text that ends in a field token.

**Filtering** (`filterByFields`, `taskMatchesFields`, `subtaskMatchesFields`): a selection `{ platform: ["app"] }` keeps a task when, for every selected field, its own value or the value of any of its sub-tasks is one of the selected ids (AND across fields, OR within one). A field with nothing selected is not filtered.

**CLI** (`packages/cli/src/commands.ts`): `gitask fields`, `gitask field set`, `gitask subtask field`, `subtask add --field`, and `--field key=id[,id]` on `board` and `report` (`fieldSelection` checks the key and every id against the config before anything is read or written, then `filterByFields` or the core writers run). The grouping of reports by a field (`--by`) is not built.

## `sprint`

```json
{ "sprint": { "lengthDays": 14, "estimate": "points", "doneColumns": ["5-done", "6-deploy"],
  "unfinished": "backlog", "resetStatus": "2-todo" } }
```

| Key | Rule | Default |
|---|---|---|
| `lengthDays` | integer 1 to 60 | `14` |
| `estimate` | `points` `hours` `none` | `points` |
| `doneColumns` | existing column folders; unknown names are dropped | `5-done`, `6-deploy`, those that exist |
| `unfinished` | `backlog` `next`: where unfinished work goes at close | `backlog` |
| `resetStatus` | existing column, not a done one, that a carried-over task moves to, or `null` to keep its status | `2-todo`, else `null` |

Without a `sprint` object sprints are off: `_sprints/` is not read and `Board.sprints` is absent (the [task headers](sprints.md#task-headers) are still parsed, so a host shows them only when `Board.sprints` is present). `"sprint": {}` turns sprints on with the defaults. **Reading** (`parseSprintConfig`, `readSprintConfig(dir, columns)`): each key is checked alone and falls back to its default; a missing, malformed or symlinked file means off. Edit the file by hand. Sprint files and task headers: [sprints.md](sprints.md).
