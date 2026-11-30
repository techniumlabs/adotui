import { glyph, palette, type Badge } from "../../theme";

export const runBadge = (run: { state?: string; result?: string }): Badge => {
  const displayStatus = !run.state || run.state.toLowerCase() === "completed"
    ? run.result ?? run.state ?? "unknown" : run.state;
  const status = displayStatus.toLowerCase();
  switch (status) {
    case "succeeded": return { symbol: glyph.check, label: "succeeded", color: palette.ok };
    case "failed": return { symbol: glyph.cross, label: "failed", color: palette.danger };
    case "succeededwithissues":
    case "partiallysucceeded": return { symbol: glyph.pending, label: "partial", color: palette.warn };
    case "skipped": return { symbol: glyph.dot, label: "skipped", color: palette.muted };
    case "canceled":
    case "cancelled": return { symbol: glyph.cross, label: "canceled", color: palette.muted };
    case "inprogress": return { symbol: glyph.clock, label: "running", color: palette.info };
    case "canceling":
    case "cancelling": return { symbol: glyph.clock, label: "canceling", color: palette.warn };
    case "notstarted":
    case "pending": return { symbol: glyph.pending, label: "pending", color: palette.muted };
    default: return { symbol: glyph.dot, label: displayStatus, color: palette.muted };
  }
};

export const runCreated = (date: string | undefined): string => {
  if (!date) return "—";
  const parsed = new Date(date);
  if (!Number.isFinite(parsed.getTime())) return date;
  return `${parsed.toISOString().slice(0, 16).replace("T", " ")}Z`;
};
