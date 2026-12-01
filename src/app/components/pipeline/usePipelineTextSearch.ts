import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { PIPELINE_DETAIL_SCROLL_COLUMNS } from "../../constants";
import { usePipelineFilter } from "./usePipelineFilter";

const matchOffset = (line: string, query: string): number => {
  const column = line.toLowerCase().indexOf(query.toLowerCase());
  return Math.max(0, Array.from(line.slice(0, column)).length - PIPELINE_DETAIL_SCROLL_COLUMNS);
};

export const usePipelineTextSearch = ({
  active, lines, offset, setOffset, horizontalOffset, setHorizontalOffset, onLockChange,
}: {
  active: boolean;
  lines: string[];
  offset: number;
  setOffset: Dispatch<SetStateAction<number>>;
  horizontalOffset: number;
  setHorizontalOffset: Dispatch<SetStateAction<number>>;
  onLockChange: (locked: boolean) => void;
}) => {
  const [query, setQuery] = useState("");
  const [matchIndex, setMatchIndex] = useState(0);
  const restore = useRef({ offset: 0, matchIndex: 0, horizontalOffset: 0 });
  const search = usePipelineFilter({
    active, value: query, setValue: setQuery, onLockChange,
    onStart: () => { restore.current = { offset, matchIndex, horizontalOffset }; },
    onCancel: () => {
      setOffset(restore.current.offset);
      setHorizontalOffset(restore.current.horizontalOffset);
      setMatchIndex(restore.current.matchIndex);
    },
  });
  const matches = useMemo(() => {
    if (!query.trim()) return [];
    const needle = query.toLowerCase();
    return lines.flatMap((line, index) => line.toLowerCase().includes(needle) ? [index] : []);
  }, [lines, query]);
  useEffect(() => {
    if (!search.editing || !matches.length) return;
    setMatchIndex(0);
    setOffset(matches[0]!);
    setHorizontalOffset(matchOffset(lines[matches[0]!]!, query));
  }, [search.editing, matches, lines, query, setOffset, setHorizontalOffset]);
  const jump = (direction: 1 | -1) => {
    if (!matches.length) return;
    const next = (Math.min(matchIndex, matches.length - 1) + direction + matches.length) % matches.length;
    setMatchIndex(next);
    setOffset(matches[next]!);
    setHorizontalOffset(matchOffset(lines[matches[next]!]!, query));
  };
  return { ...search, query, matches, matchIndex: Math.min(matchIndex, matches.length - 1), jump };
};
