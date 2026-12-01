# adotui

Terminal UI for monitoring pull requests and YAML pipelines across multiple Azure DevOps organizations and projects, talking to the Azure DevOps REST API directly (the Azure CLI is only an optional way to sign in) — the way `ghui` is a terminal UI for GitHub.

## Status

- Bun + Ink + React + TypeScript
- Grouped organization / repository / pull request view with split-pane layout
- Keyboard-first navigation with filter search and dynamic focus
- **Live Azure DevOps backend over REST** (multi-org, multi-repo; sign in with `az login` or a PAT)
- Real PR actions: approve, reject, abandon, complete
- Detailed pull request view with side-by-side metrics and diff/comment tabs
- YAML pipeline browser with run history, stages, jobs, logs, queue, cancellation and ZIP export
- Auto-discovery of repositories per project
- Initial load + manual/auto refresh against Azure DevOps
- Mock fallback for offline/demo use

## Installation

### Homebrew (macOS / Linux)

```bash
brew tap techniumlabs/adotui https://github.com/techniumlabs/adotui
brew install adotui
```

### Shell Script (macOS / Linux / Windows Git Bash)

```bash
curl -fsSL https://raw.githubusercontent.com/techniumlabs/adotui/main/install.sh | bash
```

> [!NOTE]
> On Windows PowerShell, `curl` is a built-in alias for `Invoke-WebRequest` which does not support the same flags. To bypass the alias, use `curl.exe` instead, or run the command inside Git Bash:
> ```bash
> curl.exe -fsSL https://raw.githubusercontent.com/techniumlabs/adotui/main/install.sh | bash
> ```

### Manual Download

Download the binary for your platform from [Releases](https://github.com/techniumlabs/adotui/releases):

| Platform | Binary |
|----------|--------|
| Linux x64 | `adotui-linux-x64` |
| Linux ARM64 | `adotui-linux-arm64` |
| macOS x64 | `adotui-macos-x64` |
| macOS ARM64 (Apple Silicon) | `adotui-macos-arm64` |
| Windows x64 | `adotui-windows-x64.exe` |
| Windows ARM64 | `adotui-windows-arm64.exe` |

### From Source

```bash
git clone https://github.com/techniumlabs/adotui.git
cd adotui
bun install
bun run start
```

## Prerequisites

1. Credentials for your Azure DevOps organizations — either:
   - the [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli) signed in with `az login` (adotui only asks it for a token; the `azure-devops` extension is **not** needed), or
   - a personal access token, via `export AZURE_DEVOPS_EXT_PAT=<your-pat>` or `pat` in the config. Approving, rejecting, abandoning and completing PRs need the **Code (Read & write)** scope. Browsing pipelines and logs needs **Build (Read)**; queueing or cancelling runs needs **Build (Read & execute)** and the corresponding project permissions.

   A PAT, when set, is used **instead of** `az login`. If you see "Azure DevOps rejected your personal access token", fix or remove it (also from the config's `pat`) and `az login` is used again — no restart needed.
2. [Git](https://git-scm.com/downloads) on your `PATH` (adotui uses `git diff` to compute file diffs; this is what makes diffs work on Windows).

## Configuration

adotui reads a JSON config describing which organizations and projects to
monitor. Repositories are auto-discovered per project unless you list them
explicitly. If `$ADOTUI_CONFIG` is set, that file is the only one read.
Otherwise config is searched in this order:

1. `$XDG_CONFIG_HOME/adotui/config.json`
2. `~/.config/adotui/config.json`
3. `~/.adotui.json`
4. `./adotui.config.json` (in the current directory or any parent)

### Interactive Configuration Wizard

If no configuration file is found, `adotui` automatically launches the interactive setup configuration wizard.

You can also force open the configuration wizard at any time to add, edit, or delete projects and configure a Personal Access Token (PAT) by running:

```bash
adotui setup
# or
adotui init
```

Within the configuration wizard:
- Navigate menu items and form inputs using **Tab** / **Shift+Tab** or **Arrow keys**.
- Select a menu option or advance fields by pressing **Enter**.
- Press **Enter** on an existing project item to edit it.
- Press **Backspace** or **Delete** on an existing project item in the list to remove it.
- View keyboard instructions or general CLI tips by selecting **❓ Keyboard & CLI Help**.
- Save and load the configuration by selecting **✓ Save & Load Configuration**. Edits are written back to the config file that was loaded, keeping settings the wizard doesn't edit (`status`, `top`, `reviewer`, `creator`). A new config goes to `$ADOTUI_CONFIG` if set, otherwise `./adotui.config.json`. A file holding a PAT is saved with owner-only permissions.

Example (`adotui.config.example.json`):


```json
{
  "status": "active",
  "top": 50,
  "projects": [
    { "organization": "https://dev.azure.com/contoso", "project": "Platform" },
    {
      "organization": "https://dev.azure.com/contoso",
      "project": "Payments",
      "repositories": ["payments-api", "payments-web"]
    },
    { "organization": "https://dev.azure.com/fabrikam", "project": "Engineering" }
  ]
}
```

Optional top-level fields: `status` (`active` | `completed` | `abandoned` | `all`,
default `active`), `top` (optional cap on PRs kept per repo; all PRs are kept when unset), `reviewer` and
`creator` (filter by user).

## Run

```bash
bun install
bun run start      # run
bun run dev        # watch mode
bun run typecheck  # tsc
```

### Demo / offline mode

Skip Azure and show sample data:

- **Linux / macOS**:
  ```bash
  ADOTUI_MOCK=1 bun run start
  ```
- **Windows (PowerShell)**:
  ```powershell
  $env:ADOTUI_MOCK="1"; bun run start
  ```

## Keybindings

The footer lists the shortcuts for your current context; press `?` in the app
for the full reference. The canonical table lives in `src/app/keymap.ts`.

- `tab` / `shift+tab`: cycle pane focus forward / backward
- `↑` / `↓`: navigate items in the focused pane
- `1`-`3`: PR tabs — Overview, Diff, Comments (`4` Pipelines in debug builds)
- `P`: open the standalone YAML pipeline browser; `P` returns to PRs
- `h` / `←`: back to the PR list from a PR tab
- `enter`: tree → focus the PR list · list → open the PR overview
- `v`: cycle the tree filter (me → with-prs → all)
- `/`: live filter for the current view (PRs; files when in Diff)
- `:`: command mode (`filter <query>`, `find <query>`, `refresh`, `help`…)
- `r`: refresh · `R` inside Comments/Pipelines: reload that view
- `a` / `x` / `b` / `c`: approve / reject / abandon / complete the selected PR
- `N`: new pull request in the selected repository (tab/shift+tab between fields; type to filter branches, ↑/↓ or the wheel to scroll them; title defaults from the source branch; reviewers by e-mail, with suggestions taken by →; optional draft; problems are shown under each field)
- `o`: open the selected PR in the browser
- Diff: `←`/`→` switch files · `g`/`G` top/bottom · `n` comment on a line
- Comments: `n` new · `r` reply · `e` edit · `d` delete · `s` resolve
- `?`: help view · `q`: quit

All mutating actions (approve, reject, abandon, complete/merge, comment
delete, pipeline run and cancellation) require an explicit `y` confirmation — Enter does not confirm.

### YAML pipelines

Press `P` to switch to pipelines, choose an organization/project with `↑`/`↓`
or `k`/`j` (`h`/`l` jump organizations), then use `Tab` or `→` to focus the pipeline
list. Pipelines appear at the root or inside their folders; `Enter`, `Space`
or `←`/`→` collapses or expands a selected folder. Press `/` in the project
pane to filter organizations/projects, in the pipeline list to search
pipeline names and folder paths, in run history to filter runs, or in a
timeline to filter stages, jobs, steps and issues. Timeline matches include
their ancestors, even inside collapsed nodes; clear the filter to collapse
or expand the tree again. Filtering is live: `Enter` applies, `Esc`
restores the previous filter, and an empty filter shows all. Matching pipelines
are shown with their ancestor folders, even if those folders were collapsed.
In logs and timeline details, `/` finds text without hiding surrounding lines;
use `n`/`N` to move between matches and `h`/`l` to scroll horizontally.
`↑`/`↓`, `k`/`j`, or `PgUp`/`PgDn` moves through pipeline, run, and timeline
lists; `k`/`j` also scrolls logs. `Enter` on a pipeline opens
its run history, then a run's timeline; select a
step and press `Enter` to view its log. `Space` expands or collapses a timeline
row, `Esc` goes back, and `R` reloads the current view. Active runs and logs
refresh automatically. The timeline shows a colored status for each stage,
job, and step, with timestamps and issues for the selected item. Rerun stages
show each attempt separately, newest first, with their own jobs, steps and
logs. Older attempts are marked `previous` and can be expanded or collapsed
independently; use `/` to search attempt numbers or previous attempts. Logs show
the selected step, line numbers and the current position. Press `i` on a
timeline item to inspect its complete details and issues; scroll vertically
with `j`/`k` and horizontally with `h`/`l` or the arrow keys. In details or
logs, `g`/`G` jumps to
the beginning/end. Run status uses colored symbols; IDs and UTC creation
times appear when the terminal is wide enough. The history shows everything
returned by Azure's runs API, which has a 10,000-run limit; a warning appears
at that limit.

Use `n` on a pipeline to queue a run. Leave the branch empty for the pipeline
default, type a branch or choose a suggested Azure Repos branch with `↑`/`↓`.
The form reads the pipeline YAML from that branch and shows its declared
parameters and defaults. Changing branches reloads the declared parameters and
resets their edits. Use `Space` to cycle boolean or allowed values. For
`stringList` parameters, navigate the displayed options with `j`/`k` or the
arrow keys and press `Space` or `Enter` to toggle each selection; `?` means the
pipeline default is unknown until an option is selected. Edit other complex values as JSON. Unchanged
parameters use the pipeline's defaults. `Tab` moves
between fields; additional parameters and non-secret variables can also be
added manually. Parameter discovery needs access to the YAML repository (for
Azure Repos, a PAT needs **Code (Read)**); the form shows an error if it cannot
read or interpret the YAML.
Use pipeline-defined secrets instead of entering secrets into the terminal.
Use `c` on an active run to request cancellation. In a run timeline, select a
completed **stage**, press `r`, then `y` to rerun **all jobs in that stage**
within the same run, using its original inputs. `n` or `Esc` cancels the
confirmation; `R` still reloads. Running/pending stages, jobs and individual
steps cannot be rerun this way. Select the latest attempt when rerunning a
stage; older attempts are read-only. The stage must have a YAML identifier.
Azure DevOps enforces retry eligibility and permissions (**Build: Read &
execute** for a PAT); errors are shown in the timeline. After an ambiguous
failure, check the run before retrying, since Azure may already have accepted
the request. The timeline reloads after a rerun request and polls for updates.
From a run timeline, `d`
downloads the entire log archive to a chosen file path; an existing file
requires overwrite confirmation. An ambiguous queue failure may still have
created a run, so check the run history before retrying.

### Repositories, branches and tags

Press `B` to open the repository browser. It lists all Azure Repos repositories
in configured projects, including repositories with no pull requests. Choose a
project, then use `Tab` or `Enter` to focus the repository list. `Enter` opens a
repository with four tabs: `1` General (the default), `2` Branch, `3` Tags, and
`4` Settings. Click a tab or press its number to switch; `b` and `t` also open
Branch and Tags. General shows repository details and ref counts; Settings
shows the default branch, repository status and locked-ref counts (read-only).
`/` filters the focused project, repository, branch or tag list,
`j`/`k` or the arrow keys move selection, and `R` reloads.

Press `n` in a branch/tag list to create that kind of ref. Enter a name and a
source branch/tag (use `refs/heads/...` or `refs/tags/...` if names overlap),
or a full commit SHA. The selected ref is the initial source; use `↑`/`↓` in
the source field to choose another. `Tab` moves fields, `Enter` prepares the
creation, and `y` confirms. Tags created here are lightweight; existing
annotated tags are displayed and can be used as sources.

Press `d` to delete the selected ref, then `y` to confirm or `n`/`Esc` to cancel.
Default branches and locked refs cannot be deleted here. Deletion uses the
selected ref's exact object ID: a concurrently changed ref is not deleted.
Creating a ref never overwrites an existing one. Azure DevOps permissions
and policies still apply (a PAT needs **Code: Read & write**, and branch
deletion requires **Force push (rewrite history, delete branches and tags)**
permission). If Azure returns `forcePushRequired`, ask a repository administrator
to allow that permission for the identity used by your PAT or Azure CLI login:
**Repos > Branches > ... > Branch security** for the selected branch, or
**Project settings > Repositories > repository > Security** at repository scope.
An effective Deny (including an inherited group Deny) must be resolved by the
administrator; PAT scopes alone do not grant repository permissions. Reloading
or adding a force flag cannot bypass this check. Errors remain visible;
after a connection failure, reload before retrying.
`Esc` returns to repositories; `B` returns to pull requests.

### Mouse

Click a tree row, a PR, a tab label or a file to select it; the wheel scrolls
the focused pane like ↑/↓. Actions (approve, abandon, complete…) stay on the
keyboard so a stray click can never start one. adotui runs full-screen while
the mouse is on and restores the terminal on exit. Because the app now
receives clicks, copy text with **Shift+drag** (Option+drag in macOS
Terminal). Turn it off with `--no-mouse` or `ADOTUI_NO_MOUSE=1`; under tmux,
`set -g mouse on` passes clicks through.

Completing a PR is asynchronous on Azure DevOps: it accepts the request first
and merges afterwards. adotui watches the PR for up to 15 seconds and reports
what happened — merged, or why it was not (merge conflicts, blocked by branch
policy) — and only shows the PR as completed once it is. If Azure DevOps has
not decided by then, the banner says the completion was requested; press `r`
to check.

## How it works

- `src/data/config.ts` — loads and validates the multi-org/project config.
- `src/data/command.ts` — CLI-agnostic process runner on `node:child_process` (run / runJson).
- `src/data/azureCommon.ts` — constants for the `az` CLI (used only to obtain a token).
- `src/data/azureIdentity.ts` — the signed-in identity (`connectionData`), used by votes and the "me" filter.
- `src/data/adoFetch.ts` — REST client (cached auth, 429/401 retries, readable errors).
- `src/data/azure.ts` — barrel over `azureLoad` (tree orchestration) / `azureDiscovery` (projects, repos, PR listing) / `azurePrDetails` (lazy per-PR details) / `azureRest` / `azureDiff` / `azureActions`.
- `src/data/azurePipelines.ts` — project YAML pipelines, run history, timelines, logs, queue and cancellation.
- `src/data/constants.ts` — data-layer tunables (timeouts, retries, page sizes, HTTP statuses); `src/data/refs.ts` — `PrScope` / `RepoRef` addressing.
- `src/data/azureNormalize.ts` — maps Azure DevOps JSON to the domain model.
- `src/app/dataController.ts` — orchestrates loading, refresh, and mock fallback.
- `src/app/store.ts` + `src/app/actions/` — module-global Zustand store with stable, module-level action functions (toasts, refresh, selection, confirm pipeline, completion editor, command dispatch).
- `src/app/hooks/useAppState.ts` — subscribes to the store, derives the current selection, and owns the lifecycle effects.
- `src/app/hooks/useAppKeyboard.ts` — routes keyboard events to dedicated handlers under `src/app/hooks/keyboard/` (`globals.ts`, `filesKeyboard.ts`, etc.) using a central dispatch table.

## Azure DevOps API usage

Reads go straight to the REST API (`api-version=7.1`) through
`src/data/adoFetch.ts`, which handles auth, throttling retries and error
mapping:

- `GET _apis/projects` — project discovery
- `GET {project}/_apis/git/repositories` — repository discovery
- `GET {project}/_apis/git/pullrequests` — pull requests (paged)
- `GET {project}/_apis/policy/evaluations` — check/policy rollups
- `GET .../pullRequests/{id}/iterations[/{n}/changes]` — changed files
- `GET .../pullRequests/{id}/threads` (+ POST/PATCH/DELETE) — comments
- `GET .../pullRequests/{id}/workitems` + `_apis/wit/workitems` — work items
- `GET {project}/_apis/build/builds` — pipeline runs
- `GET {project}/_apis/pipelines` and `.../pipelines/{id}/runs` — YAML pipelines and their run history
- `POST .../pipelines/{id}/runs` — queue a pipeline
- `GET .../build/builds/{id}/timeline` and `.../logs[/{logId}]` — timeline and logs
- `PATCH .../build/builds/{id}` — request run cancellation
- `GET .../items` — file contents for diffs

PR actions are REST calls too:

- `GET _apis/connectionData` — the signed-in identity (id and sign-in address)
- `PUT .../pullrequests/{id}/reviewers/{me}` — approve (`10`) / reject (`-10`)
- `PATCH .../pullrequests/{id}` — abandon, or complete with the chosen merge
  strategy (all four are supported). Completion sends the source commit you
  reviewed, so Azure DevOps refuses it if the branch has moved since.

The `az` CLI is only used for one thing: `az account get-access-token` — a
bearer token, cached until it expires (`AZURE_DEVOPS_EXT_PAT` is used instead
when set).
