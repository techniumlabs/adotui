import React, { useRef, useState } from "react";
// Exclusive creation and inode checks prevent unconfirmed overwrites.
import { open, stat } from "node:fs/promises";
import { Box, Text, useInput } from "ink";
import { getRunLogsZip, type RunTarget } from "../../../data/azurePipelines";
import { isChord } from "../../hooks/keyboard/keys";
import { palette } from "../../theme";

type ExistingFile = { dev: number; ino: number; bytes: Uint8Array; path: string };

export const PipelineDownload: React.FC<{ target: RunTarget; onBack: () => void }> = ({ target, onBack }) => {
  const [path, setPath] = useState(`run-${target.runId}-logs.zip`);
  const [existing, setExisting] = useState<ExistingFile | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [message, setMessage] = useState("");

  const save = async (): Promise<void> => {
    if (busyRef.current) return;
    if (!path.trim()) { setMessage("Enter a destination file path."); return; }
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    try {
      const bytes = await getRunLogsZip(target);
      try {
        const file = await open(path, "wx", 0o600);
        try { await file.writeFile(bytes); } finally { await file.close(); }
        setMessage(`Saved: ${path}`);
      } catch (cause) {
        if (!(cause instanceof Error) || !("code" in cause) || cause.code !== "EEXIST") throw cause;
        const info = await stat(path);
        if (!info.isFile()) throw new Error("Destination is not a regular file.", { cause });
        setExisting({ path, bytes, dev: info.dev, ino: info.ino });
      }
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : String(cause));
    } finally { busyRef.current = false; setBusy(false); }
  };
  const overwrite = async (item: ExistingFile): Promise<void> => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    try {
      const file = await open(item.path, "r+");
      try {
        const info = await file.stat();
        if (!info.isFile() || info.dev !== item.dev || info.ino !== item.ino) throw new Error("Destination changed; choose it again.");
        await file.truncate(0);
        await file.writeFile(item.bytes);
      } finally { await file.close(); }
      setMessage(`Saved: ${item.path}`);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : String(cause));
    } finally { busyRef.current = false; setExisting(null); setBusy(false); }
  };
  useInput((input, key) => {
    if (isChord(input, key) || busyRef.current) return;
    if (existing) {
      if (input === "y" || input === "Y") void overwrite(existing);
      else if (input === "n" || key.escape) setExisting(null);
      return;
    }
    if (key.escape) onBack();
    else if (key.return) void save();
    else if (key.backspace || key.delete) setPath((value) => value.slice(0, -1));
    else if (input && !key.ctrl && !key.meta) setPath((value) => value + input);
  });
  return (
    <Box flexGrow={1} marginLeft={1} borderStyle="round" borderColor={palette.accent} flexDirection="column" paddingX={1}>
      <Text bold color={palette.accent}>Download run #{target.runId} logs</Text>
      <Text>Destination: {path}▌</Text>
      {existing && <Text color={palette.warn}>File exists. Overwrite {existing.path}? y/n</Text>}
      {busy && <Text color={palette.muted}>Downloading / saving…</Text>}
      {message && <Text color={message.startsWith("Saved:") ? palette.ok : palette.danger} wrap="truncate-end">{message}</Text>}
      <Text color={palette.muted}>Enter save · Esc back</Text>
    </Box>
  );
};
