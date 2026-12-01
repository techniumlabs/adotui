export type TimelineAttempt = { attempt: number; recordId: string; timelineId: string };
export type TimelineRecord = {
  id: string;
  identifier?: string;
  attempt?: number;
  previousAttempts?: TimelineAttempt[];
  isPreviousAttempt?: boolean;
  parentId?: string | null;
  name: string;
  type: string;
  order?: number;
  state?: string;
  result?: string;
  startTime?: string;
  finishTime?: string;
  log?: { id: number } | null;
  details?: { id?: string } | null;
  issues?: { type?: string; message?: string }[];
};

type Timeline = { id?: string; records?: TimelineRecord[] };
type TimelineRequest = {
  id?: string;
  rootId?: string;
  parentId?: string | null;
  previous?: boolean;
  attempt?: number;
};

const subtree = (records: TimelineRecord[], rootId: string | undefined): TimelineRecord[] => {
  if (!rootId) return records;
  if (!records.some((record) => record.id === rootId)) {
    throw new Error(`Previous timeline attempt is missing record ${rootId}.`);
  }
  const children = new Map<string, string[]>();
  for (const record of records) {
    if (!record.parentId) continue;
    const siblings = children.get(record.parentId) ?? [];
    siblings.push(record.id);
    children.set(record.parentId, siblings);
  }
  const included = new Set<string>();
  const pending = [rootId];
  while (pending.length) {
    const id = pending.pop()!;
    if (included.has(id)) continue;
    included.add(id);
    pending.push(...(children.get(id) ?? []));
  }
  return records.filter((record) => included.has(record.id));
};

/** Historical snapshots can reuse record IDs, so scope their UI IDs to the owning timeline. */
const scopedRecords = (records: TimelineRecord[], request: TimelineRequest, timelineId: string): TimelineRecord[] => {
  const prefix = request.previous ? `previous:${timelineId}:` : "";
  const ids = new Set(records.map((record) => record.id));
  return records.map((record) => {
    let parentId = request.parentId;
    if (record.parentId && ids.has(record.parentId)) parentId = `${prefix}${record.parentId}`;
    else if (!request.rootId && record.parentId) parentId = record.parentId;
    return {
      ...record, id: `${prefix}${record.id}`, parentId,
      ...(request.previous ? { isPreviousAttempt: true, attempt: record.attempt ?? request.attempt } : {}),
    };
  });
};

export const loadTimelineRecords = async (load: (id?: string) => Promise<Timeline>): Promise<TimelineRecord[]> => {
  const timelines = new Map<string, Timeline>();
  const result = new Map<string, TimelineRecord>();
  const historicalParents = new Map<string, string>();
  const queue: TimelineRequest[] = [{}];
  const seen = new Set<string>();
  while (queue.length) {
    const request = queue.shift()!;
    let timeline = timelines.get(request.id ?? "");
    if (!timeline) {
      timeline = await load(request.id);
      if (!Array.isArray(timeline.records)) throw new Error("Run timeline response is missing its records.");
      timelines.set(request.id ?? "", timeline);
      if (timeline.id) timelines.set(timeline.id, timeline);
    }
    const timelineId = timeline.id ?? request.id ?? "";
    const key = JSON.stringify([timelineId, request.rootId, !!request.previous]);
    if (seen.has(key)) continue;
    seen.add(key);
    const records = subtree(timeline.records!, request.rootId);
    const normalized = scopedRecords(records, request, timelineId);
    records.forEach((record, index) => {
      const current = normalized[index]!;
      result.set(current.id, current);
      if (request.previous && record.parentId) historicalParents.set(current.id, `previous:${timelineId}:${record.parentId}`);
      if (record.details?.id) queue.push({
        id: record.details.id, parentId: current.id, previous: request.previous, attempt: request.attempt,
      });
      for (const previous of record.previousAttempts ?? []) {
        if (!previous.timelineId || !previous.recordId || !Number.isInteger(previous.attempt) || previous.attempt < 1) {
          throw new Error(`Invalid previous attempt reference for ${record.name}.`);
        }
        queue.push({
          id: previous.timelineId, rootId: previous.recordId, parentId: current.parentId,
          previous: true, attempt: previous.attempt,
        });
      }
    });
  }
  return [...result.values()].map((record) => {
    const parentId = historicalParents.get(record.id);
    return parentId && result.has(parentId) ? { ...record, parentId } : record;
  });
};
