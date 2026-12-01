import { useEffect, useRef, useState } from "react";
import { useInput } from "ink";
import { rerunPipelineStage, type RunTarget, type TimelineRecord } from "../../../data/azurePipelines";
import { isChord } from "../../hooks/keyboard/keys";

export const useStageRerun = ({
  target, active, reload, onLockChange,
}: {
  target: RunTarget;
  active: boolean;
  reload: () => void;
  onLockChange: (locked: boolean) => void;
}) => {
  const [pending, setPending] = useState<TimelineRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const accepted = useRef<TimelineRecord | null>(null);
  const busyRef = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const request = (record: TimelineRecord | undefined) => {
    setError(null);
    setNotice(null);
    if (!record || record.type.toLowerCase() !== "stage") {
      setError("Select a stage to rerun, not a job or step.");
    } else if (record.isPreviousAttempt) {
      setError("Select the latest stage attempt to rerun.");
    } else if (record.state?.toLowerCase() !== "completed") {
      setError("Only completed stages can be rerun.");
    } else if (!record.identifier?.trim()) {
      setError("This stage has no YAML identifier; it cannot be rerun.");
    } else if (accepted.current?.identifier === record.identifier && (record.attempt ?? 1) <= (accepted.current.attempt ?? 1)) {
      setError("A rerun was already requested for this attempt. Reload to check its progress.");
    } else {
      setPending(record);
      onLockChange(true);
    }
  };
  const confirm = () => {
    if (!pending?.identifier || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    void rerunPipelineStage({ ...target, stageRefName: pending.identifier }).then(() => {
      if (!mounted.current) return;
      accepted.current = pending;
      setNotice(`Rerun requested for stage "${pending.name}".`);
      reload();
    }).catch((cause: unknown) => {
      if (!mounted.current) return;
      const message = cause instanceof Error ? cause.message : String(cause);
      setError(`${message} Check the run before retrying.`);
    }).finally(() => {
      busyRef.current = false;
      if (!mounted.current) return;
      setBusy(false);
      setPending(null);
      onLockChange(false);
    });
  };
  useInput((input, key) => {
    if (isChord(input, key) || busyRef.current) return;
    if (input === "y" || input === "Y") confirm();
    else if (input === "n" || key.escape) { setPending(null); onLockChange(false); }
  }, { isActive: active && pending !== null });
  const awaitingUpdate = (records: TimelineRecord[]): boolean => {
    const previous = accepted.current;
    if (!previous) return false;
    const current = records.find((record) => !record.isPreviousAttempt && record.identifier === previous.identifier && record.type.toLowerCase() === "stage");
    // Azure can return the completed attempt immediately after accepting a retry.
    return !current || (current.state === "completed" && (current.attempt ?? 1) <= (previous.attempt ?? 1));
  };
  return {
    pending: pending !== null, error, notice, request, awaitingUpdate,
    hint: pending ? `y/n: Rerun all jobs in "${pending.name}" (#${target.runId})?${busy ? " (working…)" : ""}` : null,
  };
};
