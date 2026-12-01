export type KeyBinding = {
  /** Display form of the key(s), e.g. "↑/↓", "Shift+Tab". */
  keys: string;
  description: string;
  /** Only active/shown when NODE_ENV=debug. */
  debugOnly?: boolean;
};

export type KeymapSection = {
  title: string;
  bindings: KeyBinding[];
  /** Whole section only applies to debug builds. */
  debugOnly?: boolean;
};

/**
 * Single source of truth for documented keyboard shortcuts. Handlers live in
 * src/app/hooks/keyboard/ and the self-contained views; when a binding
 * changes there, update this table — HelpView and the footer render from it.
 */
export const KEYMAP: KeymapSection[] = [
  {
    title: "Global Navigation",
    bindings: [
      { keys: "Tab/Shift+Tab", description: "Cycle pane focus fwd / back" },
      { keys: "1-3", description: "PR tabs: Overview · Diff · Comments" },
      { keys: "4", description: "PR tab: Pipelines", debugOnly: true },
      { keys: "h", description: "Back to the PR list" },
      { keys: "P", description: "Open pipeline browser" },
      { keys: "B", description: "Open repository browser" },
      { keys: "v", description: "Tree filter: me → with-prs → all" },
      { keys: "/", description: "Filter current view (live)" },
      { keys: ":", description: "Command mode" },
      { keys: "r", description: "Refresh from Azure DevOps" },
      { keys: "? / q", description: "This help / quit" },
    ],
  },
  {
    title: "PR Actions (confirm with y)",
    bindings: [
      { keys: "a", description: "Approve PR" },
      { keys: "x", description: "Reject (request changes)" },
      { keys: "b", description: "Abandon PR" },
      { keys: "c", description: "Complete & merge (options)" },
      { keys: "o", description: "Open PR in browser" },
      { keys: "N", description: "New PR in the selected repo" },
    ],
  },
  {
    title: "Tree / PR List",
    bindings: [
      { keys: "↑/↓", description: "Move selection" },
      { keys: "h/l ←/→", description: "Tree: org · List: tree/detail" },
      { keys: "Enter", description: "Tree: to list · List: overview" },
      { keys: "m", description: "Comments (same as 3)" },
      { keys: "p", description: "Pipelines", debugOnly: true },
    ],
  },
  {
    title: "Diff (2)",
    bindings: [
      { keys: "←/→", description: "Prev / next file" },
      { keys: "↑/↓", description: "Move row selection" },
      { keys: "g / G", description: "Top / bottom" },
      { keys: "PgUp/PgDn", description: "Scroll a viewport" },
      { keys: "n", description: "Comment on selected line" },
    ],
  },
  {
    title: "Comments (3)",
    bindings: [
      { keys: "↑/↓", description: "Move between threads" },
      { keys: "←/→", description: "Select root / replies" },
      { keys: "n / r / e", description: "New / reply / edit" },
      { keys: "d", description: "Delete own comment (y/n)" },
      { keys: "s", description: "Toggle resolved" },
      { keys: "R", description: "Reload comments" },
    ],
  },
  {
    title: "Pipelines (4)",
    debugOnly: true,
    bindings: [
      { keys: "↑/↓", description: "Move selection" },
      { keys: "o", description: "Open run in browser" },
      { keys: "R", description: "Reload runs" },
    ],
  },
  {
    title: "Pipeline Browser (P)",
    bindings: [
      { keys: "Tab", description: "Switch project / pipeline pane" },
      { keys: "/", description: "Filter focused project / pipeline list" },
      { keys: "↑/↓ j/k", description: "Move through lists / scroll logs" },
      { keys: "Enter", description: "Open selected item" },
      { keys: "PgUp/PgDn", description: "Scroll pipeline, run or timeline list" },
      { keys: "Space / ←/→", description: "Collapse / expand pipeline folder" },
      { keys: "Esc", description: "Back one level" },
      { keys: "R", description: "Refresh current view" },
      { keys: "n / c / d", description: "Run / cancel / download ZIP" },
      { keys: "r", description: "Rerun selected completed stage (y/n)" },
      { keys: "P", description: "Return to pull requests" },
    ],
  },
  {
    title: "Repository Browser (B)",
    bindings: [
      { keys: "Tab", description: "Switch project / repository pane" },
      { keys: "/", description: "Filter the focused list" },
      { keys: "↑/↓ j/k", description: "Move selection" },
      { keys: "Enter", description: "Open repository / show selected ref" },
      { keys: "1 / 2 / 3 / 4", description: "General / Branch / Tags / Settings tabs" },
      { keys: "b / t", description: "Show branches / tags" },
      { keys: "n / d", description: "Create / delete ref (confirm y/n)" },
      { keys: "R", description: "Reload current view" },
      { keys: "Esc / B", description: "Back / return to pull requests" },
    ],
  },
  {
    title: "Command Mode (:)",
    bindings: [
      { keys: "filter <q>", description: "Filter: author: title: merge: tag:" },
      { keys: "find <q>", description: "Wildcard file filter (bare = clear)" },
      { keys: "actions", description: "approve · reject · abandon · complete" },
      { keys: "misc", description: "refresh · toggle-auto · reset · open" },
      { keys: "Esc", description: "Back to previous view" },
    ],
  },
];

export type FooterHint = { keys: string; label: string };

/** Curated subset of the keymap for the persistent footer hint bar. */
export const footerHints = (hasSelectedPr: boolean): FooterHint[] => {
  const tabRange = process.env.NODE_ENV === "debug" ? "1-4" : "1-3";
  const base: FooterHint[] = [
    { keys: "/", label: "filter" },
    { keys: ":", label: "commands" },
    { keys: "↑/↓", label: "move" },
    { keys: tabRange, label: "view tab" },
    { keys: "tab", label: "focus" },
    { keys: "P", label: "pipelines" },
    { keys: "B", label: "repositories" },
  ];
  const actions: FooterHint[] = hasSelectedPr
    ? [
        { keys: "a", label: "approve" },
        { keys: "x", label: "reject" },
        { keys: "b", label: "abandon" },
        { keys: "c", label: "complete" },
      ]
    : [{ keys: "enter", label: "open pr" }];
  return [...base, ...actions, { keys: "N", label: "new pr" }, { keys: "?", label: "help" }, { keys: "q", label: "quit" }];
};
