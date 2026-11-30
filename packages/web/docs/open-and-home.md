---
title: Open GITASK in its own window and see all your projects
description: Run gitask open to get GITASK in its own app-style window, switch between projects, and see every project on the Home page.
slug: /open-and-home
---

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

## Home

Home lists every project GITASK knows, one card each, with its cover, open and late task counts and the week's progress. Open it with `gitask open --home`, or choose **Home** in the project switcher. Click a card to open that board. Below the cards, **My tasks** lists what is assigned to you across projects, and the search box finds tasks in all of them.

## Switch projects and manage the list

The bar above a board has a project switcher. Pick a project to switch without leaving the window. **Manage projects** adds a project by its folder path or removes one from the list. Removing only forgets the project; no file is touched.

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
