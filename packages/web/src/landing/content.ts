export const links = {
  repo: "https://github.com/vannseavlong/GITASK",
  issues: "https://github.com/vannseavlong/GITASK/issues",
  releases: "https://github.com/vannseavlong/GITASK/releases/latest",
  marketplace:
    "https://marketplace.visualstudio.com/items?itemName=vannseavlong.gitask-vscode",
  openVsx: "https://open-vsx.org/extension/vannseavlong/gitask-vscode",
  npm: "https://www.npmjs.com/package/gitask-cli",
  docs: "/docs/intro",
  openDocs: "/docs/open-and-home",
  portfolio: "https://vann-seavlong.vercel.app/",
} as const

export const navItems = [
  { label: "Features", href: "#features" },
  { label: "What's new", href: "#whats-new" },
  { label: "Views", href: "#views" },
  { label: "How it works", href: "#how-it-works" },
  { label: "Download", href: "#download" },
  { label: "Docs", href: links.docs },
] as const

export const features = [
  {
    icon: "folder",
    title: "Folder is the status",
    text: "Drag a card and GITASK runs git mv. There is no status field to drift out of date.",
  },
  {
    icon: "git",
    title: "Git is the history",
    text: "Each move commits that one task file. No accounts, no server, no database.",
  },
  {
    icon: "bot",
    title: "Made for people and agents",
    text: "Plain Markdown that humans and coding agents read and write with the same rules.",
  },
  {
    icon: "terminal",
    title: "VS Code and a CLI",
    text: "The board in your editor, in its own window with gitask open, or in a browser with gitask serve. Every action also works from the terminal.",
  },
] as const

export const views = [
  {
    title: "Board",
    status: "Live",
    text: "Columns from your numbered folders, drag to move.",
    image: "board",
    alt: "The GITASK board: one column per Tasks folder, with task cards showing owner, tier and sub-task progress.",
  },
  {
    title: "Task detail",
    status: "Live",
    text: "Read a task rendered, tick its sub-tasks.",
    image: "detail",
    alt: "A task opened in the side panel with owner, tier, due date, a sub-task checklist and the rendered Markdown.",
  },
  {
    title: "List",
    status: "Live",
    text: "Sort, filter and search every task in a table.",
    image: "list",
    alt: "The List view: a sortable table of every task with status, tier, owner, due date and progress.",
  },
  {
    title: "Timeline",
    status: "Live",
    text: "Calendar and waterfall with dependencies.",
    image: "timeline",
    alt: "The Timeline view: a month calendar with tasks placed on their due dates, coloured by status.",
  },
  {
    title: "Overview",
    status: "Live",
    text: "Counts, stale tasks, overdue and recent moves.",
    image: "overview",
    alt: "The Overview view: task counts, charts by status and tier, an activity heatmap and stale tasks.",
  },
  {
    title: "Sprint",
    status: "Live",
    text: "Plan a sprint from the backlog and follow it.",
    image: "sprint",
    alt: "The Sprint tab: four tiles for tasks, done, points planned and days left, with the backlog and the sprint side by side.",
  },
  {
    title: "Home",
    status: "Live",
    text: "Every project, your tasks and a search across all of them.",
    image: "home",
    alt: "The GITASK Home page: a sidebar with every project, search across projects, totals and a card for each project.",
  },
] as const

export const commands = [
  "gitask open",
  "gitask board",
  "gitask assign Web-login-page sam-lee",
  "gitask subtask add Web-login-page \"Build login API\" --assign sam-lee",
  "gitask report --format md --from 2026-10-01",
  "gitask serve",
] as const

export const extensionId = "vannseavlong.gitask-vscode"

export const whatsNew = {
  version: "0.8.0",
  items: [
    {
      icon: "window",
      title: "Its own window",
      text: "Run gitask open for the board in an app-style window, outside VS Code. VS Code has GITASK: Open in New Window.",
    },
    {
      icon: "home",
      title: "One Home for all projects",
      text: "A card per project with its open and late tasks, and a sidebar to switch between them. Give each a cover colour or banner.",
    },
    {
      icon: "search",
      title: "My tasks and search",
      text: "See what is assigned to you across projects, and search every project with Cmd+K or Ctrl+K.",
    },
    {
      icon: "detail",
      title: "A readable task detail",
      text: "Change the status from the header, and long notes fold away. The Overview and Sprint tabs got a cleaner layout.",
    },
  ],
} as const

export const cliCommands = [
  { command: "gitask open", text: "The board in its own window, with a Home page for all your projects.", isNew: true },
  { command: "gitask projects", text: "List your projects with open and late counts, or forget one.", isNew: true },
  { command: "gitask init", text: "Create a Tasks/ folder with the six status folders." },
  { command: "gitask people", text: "List contributors; add --json for scripts." },
  { command: "gitask assign <task> <person>", text: "Set or clear a task owner." },
  { command: "gitask subtask add|assign|list", text: "Manage a task's checkboxes." },
  { command: "gitask report --format md", text: "Done report by person, to stdout or a file." },
  { command: "gitask fields | field set", text: "List your custom fields, such as Platform, and set them on a task." },
  { command: "gitask serve", text: "The board in your browser, local and token-protected." },
  { command: "gitask github plan | sync", text: "Dry-run, then sync tasks to GitHub Issues." },
  { command: "gitask board | move | new | changelog", text: "The core commands from earlier releases." },
] as const

export interface BoardCard {
  title: string
  tier: string
  owner: string
  progress: number
  column: number
  dragging?: boolean
}

export const boardCards: readonly BoardCard[] = [
  { title: "Web-login-page", tier: "T2", owner: "SL", progress: 40, column: 0 },
  { title: "Core-export", tier: "T1", owner: "VN", progress: 20, column: 0 },
  {
    title: "Ops-publish-prep",
    tier: "T3",
    owner: "AK",
    progress: 64,
    column: 1,
    dragging: true,
  },
  { title: "CLI-gitask", tier: "T1", owner: "SL", progress: 80, column: 1 },
  {
    title: "Core-changelog",
    tier: "T1",
    owner: "VN",
    progress: 100,
    column: 2,
  },
] as const
