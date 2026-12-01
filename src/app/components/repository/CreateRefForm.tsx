import React, { useRef, useState } from "react";
import { Box, Text, useInput, type Key } from "ink";
import type { GitReference, GitRefKind } from "../../../domain/types";
import { createRepositoryRef, gitRefName, sourceCommit } from "../../../data/azureRepositories";
import type { RepoRef } from "../../../data/refs";
import { isChord } from "../../hooks/keyboard/keys";
import { glyph, palette } from "../../theme";
import { ClickableBox } from "../ui/ClickableBox";

export const CreateRefForm: React.FC<{
  target: RepoRef;
  kind: GitRefKind;
  refs: GitReference[];
  initialSource: string;
  onCancel: () => void;
  onCreated: (name: string) => void;
}> = ({ target, kind, refs, initialSource, onCancel, onCreated }) => {
  const [name, setName] = useState("");
  const [source, setSource] = useState(initialSource);
  const [cursor, setCursor] = useState(0);
  const [pending, setPending] = useState<{ kind: GitRefKind; name: string; commitId: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const prepare = () => {
    try {
      const fullName = gitRefName(kind, name);
      if (refs.some((ref) => ref.name.toLowerCase() === fullName.toLowerCase())) throw new Error("That ref already exists.");
      setPending({ kind, name: fullName, commitId: sourceCommit(source, refs) });
      setError(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
  };
  const submit = () => {
    if (!pending || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    void createRepositoryRef(target, pending).then(() => onCreated(pending.name)).catch((cause: unknown) => {
      setPending(null);
      setError(`${cause instanceof Error ? cause.message : String(cause)} Check the ref list before retrying.`);
    }).finally(() => { busyRef.current = false; setBusy(false); });
  };
  const navigate = (input: string, key: Key): boolean => {
    if (pending) {
      if (input === "y" || input === "Y") submit();
      else if (input === "n" || key.escape) setPending(null);
      return true;
    }
    if (key.escape) { onCancel(); return true; }
    if (key.tab) { setCursor((cursor + (key.shift ? 2 : 1)) % 3); return true; }
    if (key.return) { if (cursor === 2) prepare(); else setCursor(cursor + 1); return true; }
    if (cursor === 1 && (key.upArrow || key.downArrow)) {
      if (refs.length) setSource(refs[(refs.findIndex((ref) => ref.name === source) + (key.upArrow ? refs.length - 1 : 1)) % refs.length]!.name);
      return true;
    }
    return false;
  };
  useInput((input, key) => {
    if (isChord(input, key) || busyRef.current || navigate(input, key)) return;
    const setter = cursor === 0 ? setName : setSource;
    if (cursor === 2) return;
    if (key.backspace || key.delete) setter((value) => value.slice(0, -1));
    else if (!key.ctrl && !key.meta && input) setter((value) => value + input);
  });
  return <Box flexGrow={1} marginLeft={1} borderStyle="round" borderColor={palette.accent} flexDirection="column" overflow="hidden">
    <Text bold color={palette.accent} wrap="truncate-end">Create {kind} — {target.repositoryId}</Text>
    {[`Name: ${name}`, `Source: ${source}`, `Create ${kind}`].map((label, index) =>
      <ClickableBox key={index} onClick={() => { if (!pending && !busyRef.current) setCursor(index); }}>
        <Text color={index === cursor ? palette.accent : palette.text} wrap="truncate-end">{index === cursor ? glyph.pointer : " "} {label}{index === cursor && index < 2 ? "▌" : ""}</Text>
      </ClickableBox>)}
    <Text color={palette.muted} wrap="truncate-end">Source: branch/tag ref or full commit SHA · ↑/↓ choose source</Text>
    {kind === "tag" && <Text color={palette.muted}>Creates a lightweight tag.</Text>}
    {error && <Text color={palette.danger} wrap="truncate-end">{error}</Text>}
    {pending && <Text color={palette.warn} wrap="truncate-end">y/n: Create {pending.name} at {pending.commitId}?{busy ? " (working…)" : ""}</Text>}
    <Text color={palette.muted} wrap="truncate-end">Tab fields · Enter next/create · Esc back</Text>
  </Box>;
};
