import React from "react";
import { ProjectBrowser, type BrowserProps } from "../ui/ProjectBrowser";
import { RepositoryWorkspace } from "./RepositoryWorkspace";

export const RepositoryBrowser: React.FC<BrowserProps> = (props) =>
  <ProjectBrowser {...props} exitKey="B" workLabel="repositories" renderWorkspace={(workspace) =>
    <RepositoryWorkspace {...workspace} />} />;
