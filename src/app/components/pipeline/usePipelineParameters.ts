import { useEffect, useState } from "react";
import type { PipelineTarget } from "../../../data/azurePipelines";
import { loadPipelineParameters } from "../../../data/pipelineParameters";
import { PIPELINE_PARAMETER_DEBOUNCE_MS } from "../../constants";
import { definedParameterInput, type DefinedParameterInput } from "./runForm";

type State = { branch: string; data: DefinedParameterInput[] | null; loading: boolean; error: string | null };

export const usePipelineParameters = ({ organizationUrl, project, pipelineId }: PipelineTarget, branch: string) => {
  const [state, setState] = useState<State>({ branch, data: null, loading: true, error: null });
  useEffect(() => {
    let active = true;
    setState({ branch, data: null, loading: true, error: null });
    const timer = setTimeout(() => {
      void loadPipelineParameters({ organizationUrl, project, pipelineId }, branch).then((definitions) => {
        if (active) setState({ branch, data: definitions.map(definedParameterInput), loading: false, error: null });
      }).catch((cause: unknown) => {
        if (active) setState({ branch, data: null, loading: false, error: cause instanceof Error ? cause.message : String(cause) });
      });
    }, branch ? PIPELINE_PARAMETER_DEBOUNCE_MS : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [organizationUrl, project, pipelineId, branch]);
  const setValue = (index: number, value: string) => {
    setState((current) => ({
      ...current,
      data: current.data?.map((item, i) => i === index ? { ...item, value, changed: true } : item) ?? null,
    }));
  };
  return { data: state.branch === branch ? state.data : null, loading: state.branch !== branch || state.loading, error: state.branch === branch ? state.error : null, setValue };
};
