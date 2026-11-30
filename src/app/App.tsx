import React from "react";
import { Box, Text, useApp } from "ink";
import { CommandBar } from "./components/CommandBar";
import { CompletionEditor } from "./components/CompletionEditor";
import { CreatePrForm } from "./components/CreatePrForm";
import { OrganizationTree } from "./components/OrganizationTree";
import { PrTabs } from "./components/PrTabs";
import { PullRequestList } from "./components/PullRequestList";
import { StatusLoader } from "./components/StatusLoader";
import { SummaryBar } from "./components/SummaryBar";
import { ToastContainer } from "./components/ToastContainer";
import { formatRelativeAge } from "./utils";
import { glyph, palette } from "./theme";
import { useAppState } from "./hooks/useAppState";
import { useAppKeyboard } from "./hooks/useAppKeyboard";
import { usePrDetails } from "./hooks/usePrDetails";
import { useTerminalSize } from "./hooks/useTerminalSize";
import { Splash } from "./components/Splash";
import { HelpView } from "./components/HelpView";
import { SetupScreen } from "./components/SetupScreen";
import { TabContent } from "./components/TabContent";
import { BannerLine, FooterHints } from "./components/AppChrome";
import { useStartupScreens } from "./hooks/useStartupScreens";
import { useMouseInput } from "./mouse/useMouse";
import { PipelineBrowser } from "./components/pipeline/PipelineBrowser";

/** `mouse`: click to select and wheel to scroll (needs the alternate screen; see main.tsx). */
export const App: React.FC<{ mouse?: boolean }> = ({ mouse = false }) => {
  const { exit } = useApp();
  const size = useTerminalSize();
  const app = useAppState();
  const { showSplash, setupLoading, beginSetupLoad } = useStartupScreens(app.state);
  // Suppress the main keyboard while the setup screen is still showing
  // (including the load it kicked off).
  useAppKeyboard(app, exit, setupLoading);
  usePrDetails(app.selectedPr, app.actions.updatePr);
  useMouseInput(mouse);


  const {
    state,
    selectedRepo,
    visiblePrs,
    selectedPr,
    totalPrs,
    repoCount,
    activePrs,
    actions,
  } = app;

  const availableContentHeight = Math.max(10, size.rows - 15);
  const maxPrs = Math.max(5, Math.floor(availableContentHeight / 2));
  // Fixed chrome rows around the main panes: header (1), banner (2),
  // summary (1), command bar (2), footer (2). The frame stays one row short
  // of the terminal so Ink can diff-render in place; when the output reaches
  // the terminal height Ink clears and repaints the whole screen on every
  // render, which showed up as constant flicker while loading.
  const chromeRows = 8;
  const frameHeight = Math.max(14, size.rows - 1);
  const paneHeight = Math.max(6, frameHeight - chromeRows);
  const treeMaxRows = paneHeight;

  if (showSplash) {
    return <Splash />;
  }

  if (state.loadState === "setup" || setupLoading) {
    return (
      <SetupScreen
        onComplete={() => {
          beginSetupLoad();
          actions.doRefresh("initial");
        }}
        loading={setupLoading && state.loadState === "loading"}
        loadingMessage={state.banner}
        progress={state.loadProgress}
      />
    );
  }

  return (
    <Box flexDirection="column" height={frameHeight} width="100%">
      <ToastContainer toasts={state.toasts} />
      {/* Header */}
      <Box paddingX={1} justifyContent="space-between" flexShrink={0}>
        <Text color={palette.accent} bold>
          {glyph.dot} ADOTUI
        </Text>
        <Text color={palette.muted}>
          Azure DevOps PR Monitor {glyph.bullet} {process.platform}
        </Text>
      </Box>

      <BannerLine state={state} />

      <Box paddingX={1} flexShrink={0}>
        <SummaryBar
          activePrs={activePrs}
          totalPrs={totalPrs}
          orgCount={state.data.organizations.length}
          repoCount={repoCount}
          autoRefresh={state.autoRefresh}
          relativeLastRefresh={formatRelativeAge(state.lastRefreshISO)}
          loadState={state.loadState}
        />
      </Box>

      <Box height={paneHeight} flexShrink={0} flexDirection="row" overflow="hidden">
        {/* Full-pane screens replace the tree and PR panes. They used to render
            below the footer, outside the fixed-height frame, where Ink clipped
            them: the completion editor was never visible. */}
        {state.focus === "help" ? (
          <HelpView />
        ) : state.focus === "pipelineBrowser" ? (
          <PipelineBrowser
            data={state.data}
            selectedOrgIndex={state.selectedOrgIndex}
            selectedProject={selectedRepo?.project}
            height={paneHeight}
            onBack={actions.closePipelineBrowser}
            onQuit={exit}
          />
        ) : state.focus === "completion" ? (
          <CompletionEditor state={state} />
        ) : state.focus === "createPr" && state.createPr ? (
          <CreatePrForm form={state.createPr} onClick={actions.clickCreatePr} />
        ) : (
          <>
            <OrganizationTree
              data={state.data}
              selectedOrgIndex={state.selectedOrgIndex}
              selectedRepoIndex={state.selectedRepoIndex}
              focus={state.focus}
              treeFilter={state.treeFilter}
              maxRows={treeMaxRows}
              onSelectNode={actions.selectTreeNode}
            />

            <Box
              flexGrow={1}
              marginLeft={1}
              flexDirection="column"
              overflow="hidden"
              borderStyle="round"
              borderColor={state.focus !== "tree" ? palette.accent : palette.border}
              width={size.columns - 20}
            >
              <PullRequestList
                pullRequests={selectedRepo?.pullRequests ?? []}
                visiblePrs={visiblePrs}
                repoName={selectedRepo?.name}
                selectedPrIndex={state.selectedPrIndex}
                focus={state.focus}
                maxPrs={maxPrs}
                currentUserEmail={state.data.currentUserEmail}
                onSelectPr={actions.selectPr}
              />
              {selectedPr && <PrTabs focus={state.focus} onSelectTab={actions.openPrTab} />}
              <TabContent app={app} />
            </Box>
          </>
        )}
      </Box>

      <CommandBar
        focus={state.focus}
        commandText={state.commandText}
        pendingConfirm={state.pendingConfirm}
        filterPrompt={
          state.focus === "filter"
            ? {
                target: state.filterTarget,
                text: state.filterTarget === "files" ? state.fileFilter : state.treeFilter,
              }
            : undefined
        }
      />

      {/* Unified Footer — swaps to the bottom-line loader during loads so
          the animation only ever rewrites the last row of the frame. */}
      {state.loadState === "loading" ? (
        <StatusLoader message={state.banner} progress={state.loadProgress} />
      ) : (
        <FooterHints hasPr={!!selectedPr} pipeline={state.focus === "pipelineBrowser"} />
      )}

    </Box>
  );
};
