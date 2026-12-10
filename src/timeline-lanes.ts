import type { FantasyDate } from "./types";

export interface TimelineLaneSource<T> {
  value: T;
  start: FantasyDate;
  end?: FantasyDate;
}

export interface TimelineLanePlacement<T> {
  value: T;
  start: FantasyDate;
  end: FantasyDate;
  visualEnd: FantasyDate;
  lane: number;
  column: number;
  columnSpan: number;
}

export interface TimelineLaneLayout<T> {
  placements: TimelineLanePlacement<T>[];
  laneCount: number;
  columnCount: number;
}

interface DraftPlacement<T> extends TimelineLanePlacement<T> {
  sourceIndex: number;
}

export function buildTimelineLaneLayout<T>(
  source: TimelineLaneSource<T>[]
): TimelineLaneLayout<T> {
  if (source.length === 0) {
    return {
      placements: [],
      laneCount: 0,
      columnCount: 0
    };
  }

  const sorted = source
    .map((entry, sourceIndex) => ({
      value: entry.value,
      start: { ...entry.start },
      end: normalizeEndDate(entry.start, entry.end),
      sourceIndex
    }))
    .sort((left, right) => {
      const startComparison = compareFantasyDate(left.start, right.start);

      if (startComparison !== 0) {
        return startComparison;
      }

      return left.sourceIndex - right.sourceIndex;
    });

  const laneTails: FantasyDate[] = [];
  const drafts: DraftPlacement<T>[] = [];

  sorted.forEach((entry) => {
    let lane = laneTails.findIndex(
      (tail) => compareFantasyDate(tail, entry.start) < 0
    );

    if (lane < 0) {
      lane = laneTails.length;
    }

    let visualEnd = { ...entry.end };

    drafts
      .filter((candidate) => candidate.lane < lane)
      .filter((candidate) =>
        dateRangesOverlap(
          entry.start,
          entry.end,
          candidate.start,
          candidate.end
        )
      )
      .forEach((candidate) => {
        if (compareFantasyDate(candidate.visualEnd, visualEnd) > 0) {
          visualEnd = { ...candidate.visualEnd };
        }
      });

    laneTails[lane] = { ...visualEnd };

    drafts.push({
      value: entry.value,
      start: { ...entry.start },
      end: { ...entry.end },
      visualEnd,
      lane,
      column: 0,
      columnSpan: 1,
      sourceIndex: entry.sourceIndex
    });
  });

  const boundaries = uniqueSortedDates(
    drafts.flatMap((placement) => [
      placement.start,
      placement.visualEnd
    ])
  );
  const columnByDate = new Map(
    boundaries.map((date, index) => [dateKey(date), index] as const)
  );

  drafts.forEach((placement) => {
    const startColumn = columnByDate.get(dateKey(placement.start)) ?? 0;
    const endColumn =
      columnByDate.get(dateKey(placement.visualEnd)) ?? startColumn;

    placement.column = startColumn;
    placement.columnSpan = Math.max(1, endColumn - startColumn + 1);
  });

  return {
    placements: drafts
      .sort((left, right) => left.sourceIndex - right.sourceIndex)
      .map(({ sourceIndex: _sourceIndex, ...placement }) => placement),
    laneCount: laneTails.length,
    columnCount: boundaries.length
  };
}

function normalizeEndDate(
  start: FantasyDate,
  end: FantasyDate | undefined
): FantasyDate {
  if (!end || compareFantasyDate(end, start) < 0) {
    return { ...start };
  }

  return { ...end };
}

function uniqueSortedDates(dates: FantasyDate[]): FantasyDate[] {
  const byKey = new Map<string, FantasyDate>();

  dates.forEach((date) => {
    byKey.set(dateKey(date), { ...date });
  });

  return [...byKey.values()].sort(compareFantasyDate);
}

function dateRangesOverlap(
  leftStart: FantasyDate,
  leftEnd: FantasyDate,
  rightStart: FantasyDate,
  rightEnd: FantasyDate
): boolean {
  return (
    compareFantasyDate(leftStart, rightEnd) <= 0 &&
    compareFantasyDate(rightStart, leftEnd) <= 0
  );
}

function compareFantasyDate(left: FantasyDate, right: FantasyDate): number {
  if (left.year !== right.year) {
    return left.year - right.year;
  }

  if (left.monthIndex !== right.monthIndex) {
    return left.monthIndex - right.monthIndex;
  }

  return left.day - right.day;
}

function dateKey(date: FantasyDate): string {
  return `${date.year}:${date.monthIndex}:${date.day}`;
}