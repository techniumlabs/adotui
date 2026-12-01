import type { AppData, CompletionOptions, MergeStrategy } from "../domain/types";

// Defined in domain/ (the data layer needs them); re-exported so app code is unchanged.
export type { CompletionOptions, MergeStrategy };

export type FocusArea = "tree" | "list" | "detail" | "command" | "completion" | "filter" | "files" | "comments" | "runs" | "help" | "createPr" | "pipelineBrowser" | "repositoryBrowser";

export type TreeFilter = string;

export type LoadState = "loading" | "ready" | "error" | "setup";

export type ConfirmKind = "approve" | "reject" | "abandon" | "complete";

/** Identifies the exact PR an action targets, captured when the action is armed. */
export type PrTarget = {
  organizationUrl: string;
  project: string;
  repository: string;
  prId: number;
  title: string;
  /** Source-branch head when the PR was shown; completing is refused if it has moved. */
  lastMergeSourceCommit?: string;
};

/**
 * A pending destructive action awaiting y/n confirmation. Carries the target
 * PR identity captured at arm-time so the action always applies to the PR the
 * user was shown, regardless of later selection/refresh changes.
 */
export type PendingConfirm =
  | {
      kind: ConfirmKind;
      target: PrTarget;
      completionOptions?: CompletionOptions;
    }
  | null;


/** A branch field: the typed filter and which of its matches is chosen. */
export type BranchPick = { query: string; pick: number };

export type CreatePrForm = {
  repo: { organizationUrl: string; project: string; name: string };
  /** null while the branch list is loading. */
  branches: string[] | null;
  defaultBranch: string | null;
  source: BranchPick;
  target: BranchPick;
  title: string;
  description: string;
  /** Comma-separated reviewer e-mails, as typed. */
  reviewers: string;
  /** Highlighted reviewer suggestion. */
  reviewerPick: number;
  /** People seen on this organization's PRs: reviewer suggestions. */
  people: { name: string; email: string }[];
  /** Active PRs of this repository, to catch a duplicate before sending. */
  openPrs: { id: number; source: string; target: string }[];
  draft: boolean;
  cursor: number;
  submitting: boolean;
  /** Why the last "create" did not go through (invalid field, unknown reviewer, Azure DevOps refusal). */
  error: string | null;
};

export type AppState = {
  data: AppData;
  selectedOrgIndex: number;
  selectedRepoIndex: number;
  selectedPrIndex: number;
  selectedFileIndex: number;
  focus: FocusArea;
  previousFocus?: FocusArea;
  commandText: string;
  completionOptions: CompletionOptions;
  completionCursor: number;
  banner: string;
  autoRefresh: boolean;
  lastRefreshISO: string;
  diffScrollOffset: number;
  diffSelectedRow: number;
  treeFilter: TreeFilter;
  fileFilter: string;
  /** Which filter the "/" prompt edits: the PR tree/list or the diff file list. */
  filterTarget: "tree" | "files";
  /** Filter value restored when the "/" prompt is cancelled. */
  filterRestore: string;
  /**
   * True while CommentsView has a text-input box open (new comment / reply).
   * When set, App.tsx must suppress ALL keyboard shortcuts — including h —
   * so the characters go to the comment text field.
   */
  commentInputActive: boolean;
  loadState: LoadState;
  /** Project fetch progress while loading (null when idle or total unknown). */
  loadProgress: { current: number; total: number } | null;
  pendingConfirm: PendingConfirm;
  fileScrollStates: Record<string, { offset: number; row: number }>;
  toasts: { id: string; message: string; type: "info" | "success" | "error" }[];
  /** The open "new pull request" form (focus "createPr"), or null. */
  createPr: CreatePrForm | null;
};
