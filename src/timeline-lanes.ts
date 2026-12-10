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

    laneTails[lane] = { ...entry.end };

    drafts.push({
      value: entry.value,
      start: { ...entry.start },
      end: { ...entry.end },
      visualEnd: { ...entry.end },
      lane,
      column: 0,
      columnSpan: 1,
      sourceIndex: entry.sourceIndex
    });
  });

  const placementsByLane = new Map<number, DraftPlacement<T>[]>();

  drafts.forEach((placement) => {
    const entries = placementsByLane.get(placement.lane) ?? [];
    entries.push(placement);
    placementsByLane.set(placement.lane, entries);
  });
  
  placementsByLane.forEach((placements) => {
    placements.sort((left, right) => {
      const startComparison = compareFantasyDate(left.start, right.start);

      if (startComparison !== 0) {
        return startComparison;
      }

      return left.sourceIndex - right.sourceIndex;
    });
  });

  const firstLane = placementsByLane.get(0) ?? [];
  firstLane.forEach((placement, column) => {
    placement.column = column;
    placement.columnSpan = 1;
  });

  for (let lane = 1; lane < laneTails.length; lane += 1) {
    const placements = placementsByLane.get(lane) ?? [];
    let nextFreeColumn = 0;

    placements.forEach((placement) => {
      const overlappingUpperPlacements = drafts.filter(
        (candidate) =>
          candidate.lane < lane &&
          dateRangesOverlap(
            placement.start,
            placement.end,
            candidate.start,
            candidate.end
          )
      );

      if (overlappingUpperPlacements.length === 0) {
        placement.column = nextFreeColumn;
        placement.columnSpan = 1;
        nextFreeColumn += 1;
        return;
      }

      const overlapStartColumn = Math.min(
        ...overlappingUpperPlacements.map((candidate) => candidate.column)
      );
      const overlapEndColumn = Math.max(
        ...overlappingUpperPlacements.map(
          (candidate) => candidate.column + candidate.columnSpan - 1
        )
      );

      placement.column = Math.max(overlapStartColumn, nextFreeColumn);
      placement.columnSpan = Math.max(
        1,
        overlapEndColumn - overlapStartColumn + 1
      );
      nextFreeColumn = placement.column + placement.columnSpan;
    });
  }

  const columnCount = Math.max(
    1,
    ...drafts.map((placement) => placement.column + placement.columnSpan)
  );

  return {
    placements: drafts
      .sort((left, right) => left.sourceIndex - right.sourceIndex)
      .map(({ sourceIndex: _sourceIndex, ...placement }) => placement),
    laneCount: laneTails.length,
    columnCount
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