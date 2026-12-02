---
title: Open GITASK in its own window and see every project
description: Run gitask open to get GITASK in its own app-style window, switch between projects, and see every project on the Home page.
slug: /open-and-home
---

import ThemedImage from '@theme/ThemedImage';
import useBaseUrl from '@docusaurus/useBaseUrl';

After this page you can open a board in its own window, outside VS Code, and move between all your projects from one place. Needs Node 20 or newer and Chrome, Edge, Brave or Chromium. This works with the next GITASK release; until then run it from a clone with `pnpm gitask open`.

## Open a project

1. In the folder that contains `Tasks/`, run:

   ```bash
   npx gitask-cli open
   ```

2. A window with only the board opens (no tabs, no address bar). If no supported browser is found, GITASK opens your default browser instead, or pass `--no-app`.

The first time, GITASK starts one small background server for all your projects and remembers the project. Run `gitask open` in another repository and it opens in a new window on the same server.

Options: `gitask open [dir]` (a different folder), `--home` (open the Home page), `--no-app` (default browser, not a window), `--browser <path>`, `--port <n>`, `--dir <Tasks folder>`.

In VS Code, run **GITASK: Open in New Window** from the Command Palette. It runs the same command for the open folder, and asks which one if you have several. It needs a trusted workspace and does not work over a remote connection.

## The sidebar

The window has a sidebar on Home and on every board. It shows the GITASK logo, **Home**, **My tasks** with the number of tasks assigned to you, every project with its open task count, **Add project**, and your name at the bottom. Click a project to switch to it without leaving the window. Use the button at the top to collapse the sidebar to icons; GITASK remembers your choice.

## Home

Home lists every project GITASK knows, one card each, with its cover, open and late task counts and the week's progress. Open it with `gitask open --home`, or choose **Home** in the sidebar. Click a card to open that board.

- **Search:** the box under the greeting finds tasks by title or ID in all your projects. Press **Cmd+K** on a Mac or **Ctrl+K** on Windows and Linux to jump to it.
- **Tiles:** open tasks, due this week, late, and done this week, across all projects.
- **Me:** pick who "my" tasks belong to. **Auto** uses your git user name.

<ThemedImage alt="The GITASK Home page with the sidebar, search, totals and a card for each project" width="1280" height="800" loading="lazy" sources={{light: useBaseUrl('/img/views/home-light.webp'), dark: useBaseUrl('/img/views/home-dark.webp')}} />


## My tasks

Choose **My tasks** in the sidebar for what is assigned to you across projects. **Due soon** shows tasks that are late or due within 7 days; **All** shows everything. Click a row to open that task in its project.

<ThemedImage alt="The My tasks page listing tasks assigned to you across projects" width="1280" height="800" loading="lazy" sources={{light: useBaseUrl('/img/views/my-tasks-light.webp'), dark: useBaseUrl('/img/views/my-tasks-dark.webp')}} />


## Change a task's status

Open a task and use the **Status** menu in its header. GITASK moves the file and commits it, the same as dragging a card on the board.

## Add and manage projects

Choose **Add project** in the sidebar to add a project by its folder path, or to rename, reorder or remove one. Removing only forgets the project; no file is touched.

From a terminal:

```bash
gitask projects
```

```text
NAME            OPEN  LATE  PATH
my-app             3     1  /home/me/my-app
```

`gitask projects remove <name|path>` forgets a project.

## Give a project a cover

Open a project's settings (the same dialog as the title and logo) and use **Cover**: a colour, or a banner image (PNG, JPG or WebP, up to 1 MiB). The cover is saved in `Tasks/gitask.json` under `project.cover`, so everyone who clones the repository sees it. A colour you choose as only yours stays on your machine.

## Is it safe?

The server listens on your own machine only and every request needs a token. The window opens with a one-time code, so the token is never in a command line. Files for the server's state are private to your user in `~/.gitask/` (set `GITASK_HOME` to move them). The server exits by itself after 30 minutes with no window open. The full model is in [Open the board in a browser](./serve.md#is-it-safe).

Next: [Open the board in a browser](./serve.md), [Project header](./project-header.md).
