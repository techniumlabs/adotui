import { useRef, useState } from "react";
import { useInput } from "ink";
import type { GitReference } from "../../../domain/types";
import { deleteRepositoryRef, GitRefUpdateError, shortRefName } from "../../../data/azureRepositories";
import type { RepoRef } from "../../../data/refs";
import { isChord } from "../../hooks/keyboard/keys";

export const useRefDelete = ({
  target, active, defaultBranch, onLockChange, onDeleted,
}: {
  target: RepoRef;
  active: boolean;
  defaultBranch?: string;
  onLockChange: (locked: boolean) => void;
  onDeleted: () => void;
}) => {
  const [pending, setPending] = useState<GitReference | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const request = (ref: GitReference | undefined) => {
    setError(null);
    if (!ref) { setError("Select a branch or tag to delete."); return; }
    if (ref.name === defaultBranch) { setError("The default branch cannot be deleted here."); return; }
    if (ref.isLocked) { setError("This ref is locked. Unlock it in Azure DevOps before deleting."); return; }
    setPending({ ...ref });
    onLockChange(true);
  };
  const remove = () => {
    if (!pending || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    void deleteRepositoryRef(target, pending).then(onDeleted).catch((cause: unknown) => {
      const message = cause instanceof Error ? cause.message : String(cause);
      setError(cause instanceof GitRefUpdateError ? message : `${message} Reload to check the ref before retrying.`);
    }).finally(() => { busyRef.current = false; setBusy(false); setPending(null); onLockChange(false); });
  };
  useInput((input, key) => {
    if (isChord(input, key) || busyRef.current) return;
    if (input === "y" || input === "Y") remove();
    else if (input === "n" || key.escape) { setPending(null); onLockChange(false); }
  }, { isActive: active && pending !== null });
  return {
    pending: pending !== null, error, request, clearError: () => setError(null),
    hint: pending ? `y/n: Delete ${shortRefName(pending.name)}?${busy ? " (working…)" : ""}` : null,
  };
};
