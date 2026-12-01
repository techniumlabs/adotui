import React from "react";
import { ProjectBrowser, type BrowserProps } from "../ui/ProjectBrowser";
import { PipelineWorkspace } from "./PipelineWorkspace";

export { projectChoices } from "../ui/ProjectBrowser";

export const PipelineBrowser: React.FC<BrowserProps> = (props) =>
  <ProjectBrowser {...props} exitKey="P" workLabel="pipelines" renderWorkspace={(workspace) =>
    <PipelineWorkspace {...workspace} />} />;
