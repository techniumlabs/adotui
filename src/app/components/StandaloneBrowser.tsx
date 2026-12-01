import React from "react";
import type { AppHandle } from "../hooks/useAppState";
import type { FocusArea } from "../types";
import { PipelineBrowser } from "./pipeline/PipelineBrowser";
import { RepositoryBrowser } from "./repository/RepositoryBrowser";

export const isBrowserFocus = (focus: FocusArea): boolean => focus === "pipelineBrowser" || focus === "repositoryBrowser";

export const StandaloneBrowser: React.FC<{ app: AppHandle; height: number; onQuit: () => void }> = ({ app, height, onQuit }) => {
  const { state, selectedRepo, actions } = app;
  const repository = state.focus === "repositoryBrowser";
  const Browser = repository ? RepositoryBrowser : PipelineBrowser;
  return <Browser data={state.data} selectedOrgIndex={state.selectedOrgIndex} selectedProject={selectedRepo?.project}
    height={height} onBack={repository ? actions.closeRepositoryBrowser : actions.closePipelineBrowser} onQuit={onQuit} />;
};
