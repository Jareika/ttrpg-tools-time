import { ItemView, Menu, Notice, WorkspaceLeaf } from "obsidian";
import type TtrpgToolsTimePlugin from "./main";
import { chooseDeleteEventMode } from "./delete-event-modal";
import {
  formatYearLabel,
  getEraForDate,
  getEraShortLabel,
  getEpochForDate,
  getMonth
} from "./calendar";
import {
  buildTimelineGridLayout,
  buildVerticalTimelineGridLayout
} from "./timeline-grid";
import { buildTimelineLaneLayout } from "./timeline-lanes";
import { syncTimelineSummaryLineClamp } from "./timeline-summary";
import { resolveMoonsForDate } from "./moons";
import type {
  CalendarTimelineStyle,
  CalendarEventDefinition,
  CalendarFile,
  FantasyDate,
  MoonPhaseData,
  TimelineAlign,
  TimelineFilterDateSelectorMode,
  TagPackFile
} from "./types";

export const TIMELINE_VIEW_TYPE = "time-timeline-view";
export const TIMELINE_FILTER_VIEW_TYPE = "time-timeline-filter-view";

const TL_CARD_WIDTH = 200;
const TL_CARD_HEIGHT = 315;
const TL_BOX_HEIGHT = 289;
const TL_SIDE_GAP_LEFT = 40;
const TL_GRID_ROWS = 2;
const TL_SIDE_GAP_RIGHT = 40;
const TL_MAX_SUMMARY_LINES = 7;
const TL_MOON_SIZE = 28;

type HorizontalEdge = "media" | "box";

type TimelineRenderItem = {
  event: CalendarEventDefinition;
  calendar: CalendarFile;
  title: string;
  summary?: string;
  imageSrc?: string;
  notePath?: string;
  start: FantasyDate;
  end?: FantasyDate;
  tagRefs: string[];
  eraRef?: string;
  epochRef?: string;
  accentColor?: string;
};

type TimelineTagInfo = {
  packId: string;
  packName: string;
  tagId: string;
  tagName: string;
  tagRef: string;
  color: string;
};

type TimelineEraInfo = {
  eraRef: string;
  calendarId: string;
  calendarName: string;
  label: string;
  color: string;
};

type TimelineEpochInfo = {
  epochRef: string;
  calendarId: string;
  calendarName: string;
  label: string;
  color: string;
};

type ResolvedTimelineStyle = {
  name: string;
  align: TimelineAlign;
  horizontalLaneLayout: boolean;
  showMoons: boolean;
  hoverPreviewImageOnly: boolean;
  moonSize: number;
  maxSummaryLines: number;
  cardWidth: number;
  cardHeight: number;
  boxHeight: number;
  gridRows: 2 | 3 | 4;
  gridColumns: 2 | 3 | 4;
  gridTileHeight: number;
  gridTileWidth: number;
  sideGapLeft: number;
  sideGapRight: number;
  colors: {
    bg?: string;
    accent?: string;
    hover?: string;
    title?: string;
    date?: string;
  };
  monthNames?: string[];
};

type TimelineFilterScrollSnapshot = {
  top: number;
  anchor?: {
    key: string;
    offset: number;
  };
};

export class TimeTimelineView extends ItemView {
  private renderToken = 0;

  constructor(leaf: WorkspaceLeaf, private readonly plugin: TtrpgToolsTimePlugin) {
    super(leaf);
  }

  getViewType(): string {
    return TIMELINE_VIEW_TYPE;
  }

  getDisplayText(): string {
    return "Timeline";
  }

  getIcon(): string {
    return "milestone";
  }

  onOpen(): Promise<void> {
    void this.refresh();
	return Promise.resolve();
  }

  onClose(): Promise<void> {
    return Promise.resolve();
  }

  refresh(): void {
    clearEl(this.contentEl);
    this.contentEl.addClass("time-timeline-view");
    void this.render();
  }

  private async render(): Promise<void> {
    const token = ++this.renderToken;
    const root = this.contentEl.createDiv({ cls: "time-timeline" });
    const calendar = this.plugin.activeCalendar;

    if (!calendar) {
      this.renderNoCalendar(root);
      return;
    }

    const allCalendars = await this.plugin.listCalendars();
    const linkedCalendarIds = new Set(calendar.linkedCalendarIds);
    const selectedCalendarIds = new Set([
      calendar.id,
      ...this.plugin.getTimelineAdditionalCalendarIds()
    ]);
    const selectedCalendars = allCalendars.filter(
      (candidate) =>
        candidate.id === calendar.id ||
        (linkedCalendarIds.has(candidate.id) &&
          selectedCalendarIds.has(candidate.id))
    );

    const [eventGroups, tagInfos] = await Promise.all([
      Promise.all(
        selectedCalendars.map(async (candidate) => ({
          calendar: candidate,
          events: await this.plugin.loadTimelineEvents(candidate.id)
        }))
      ),
      loadLinkedTagInfos(this.plugin, selectedCalendars)
    ]);

    if (token !== this.renderToken) {
      return;
    }

    const tagInfoByRef = new Map(tagInfos.map((tag) => [tag.tagRef, tag] as const));
    const allItems = eventGroups.flatMap(({ calendar: eventCalendar, events }) =>
      events.map((event) =>
        buildTimelineRenderItem(this.plugin, eventCalendar, event, tagInfoByRef)
      )
    );
    const orderedItems = [...allItems].sort(compareTimelineRenderItems);
	const filters = this.plugin.getTimelineTagFilterSnapshot();
    const tagFilteredItems = applyTimelineTagFilter(orderedItems, filters);
    const eraFilteredItems = applyTimelineEraFilter(tagFilteredItems, filters);
    const epochFilteredItems = applyTimelineEpochFilter(
      eraFilteredItems,
      filters
    );
    const visibleItems = applyTimelineDateFilter(epochFilteredItems, filters);
	const timelineStyle = resolveTimelineStyle(calendar);

    const panel = root.createDiv({ cls: "time-timeline__panel" });
    const header = panel.createDiv({ cls: "time-timeline__header" });
    const headerTop = header.createDiv({ cls: "time-timeline__header-top" });
    const headerText = headerTop.createDiv({ cls: "time-timeline__header-text" });

    headerText.createEl("h2", {
      cls: "time-timeline__title",
      text: timelineStyle.name
    });

    headerText.createEl("p", {
      cls: "time-timeline__meta",
      text: buildTimelineMetaText(
        calendar,
        selectedCalendars,
        allItems.length,
        visibleItems.length,
        filters
      )
    });
	
    if (timelineStyle.showMoons) {
      this.renderMoonStrip(headerTop, calendar, timelineStyle.moonSize);
    }

    const toolbar = header.createDiv({ cls: "time-timeline__toolbar" });
	
	const layoutMode = this.plugin.getTimelineLayoutMode();

    createActionButton(toolbar, "Today", () => {
      const content = panel.querySelector<HTMLElement>(".time-timeline__content");
      if (!content) {
        return;
      }

      const itemSelector =
        layoutMode === "vertical"
          ? ".tl-row"
          : layoutMode === "grid-horizontal" || layoutMode === "grid-vertical"
            ? ".time-timeline-grid__item"
            : ".tl-h-item";

      const ok = this.jumpContainerToDate(
        content,
        calendar.state.todayDate,
        itemSelector
      );

      if (!ok) {
        new Notice("No timeline entry found for today.");
      }
    });

    createActionButton(
      toolbar,
      "Vertical",
      () => {
        void this.plugin.setTimelineLayoutMode("vertical");
      },
      layoutMode === "vertical"
    );

    createActionButton(
      toolbar,
      "Horizontal",
      () => {
        void this.plugin.setTimelineLayoutMode("horizontal");
      },
      layoutMode === "horizontal"
    );

    createActionButton(
      toolbar,
      "Grid horizontal",
      () => {
        void this.plugin.setTimelineLayoutMode("grid-horizontal");
      },
      layoutMode === "grid-horizontal"
    );

    createActionButton(toolbar, "Grid vertical", () => {
      void this.plugin.setTimelineLayoutMode("grid-vertical");
    }, layoutMode === "grid-vertical");

    createActionButton(toolbar, "Filters", () => {
      void this.plugin.activateTimelineFilterView();
    });

    if (
      filters.include.length > 0 ||
      filters.exclude.length > 0 ||
	  filters.eraRefs !== undefined ||
      filters.year !== undefined ||
      filters.monthIndices !== undefined
    ) {
      createActionButton(toolbar, "Clear filters", () => {
        this.plugin.clearTimelineFilters();
      });
    }

    const content = panel.createDiv({ cls: "time-timeline__content" });

    if (allItems.length === 0) {
      const empty = content.createDiv({ cls: "time-calendar__empty" });
      empty.createEl("h2", { text: "No events available" });
      empty.createEl("p", {
        text: "Create some events first. They will appear here automatically."
      });
      createActionButton(empty, "Open event editor", () => {
        void this.plugin.activateEventEditorView();
      }, true);
      return;
    }

    if (visibleItems.length === 0) {
      const empty = content.createDiv({ cls: "time-calendar__empty" });
      empty.createEl("h2", { text: "No matching events" });
      empty.createEl("p", {
        text: "Your current tag filters hide all events in the timeline."
      });
      createActionButton(empty, "Clear filters", () => {
        this.plugin.clearTimelineTagFilters();
      }, true);
      return;
    }

    const timelineRoot = content.createDiv({ cls: "simple-timeline" });

    if (layoutMode === "horizontal") {
      this.renderHorizontalTimeline(timelineRoot, calendar, visibleItems, timelineStyle);
      return;
    }
	
    if (layoutMode === "grid-horizontal") {
      this.renderGridTimeline(timelineRoot, calendar, visibleItems, timelineStyle);
      return;
    }
	
    if (layoutMode === "grid-vertical") {
      this.renderVerticalGridTimeline(timelineRoot, visibleItems, timelineStyle);
      return;
    }

    this.renderVerticalTimeline(timelineRoot, calendar, visibleItems, timelineStyle);
  }

  private renderNoCalendar(root: HTMLElement): void {
    const empty = root.createDiv({ cls: "time-calendar__empty" });
    empty.createEl("h2", { text: "No calendar loaded" });
    empty.createEl("p", {
      text: "Load or create a calendar first."
    });
  }
  
  private renderMoonStrip(
    parent: HTMLElement,
    calendar: CalendarFile,
    size: number
  ): void {
    const moons = resolveMoonsForDate(calendar, calendar.state.cursorDate);

    if (moons.length === 0) {
      return;
    }

    const panel = parent.createDiv({ cls: "time-timeline__moon-panel" });
    panel.title = `Moon phases • ${formatRangeLabel(
      calendar,
      calendar.state.cursorDate,
      undefined
    )}`;

    const list = panel.createDiv({ cls: "time-timeline__moon-list" });

    moons.forEach((moon) => {
      const item = list.createDiv({ cls: "time-timeline__moon" });
      item.style.setProperty("--time-timeline-moon-size", `${size}px`);
      item.title = `${moon.name} • ${moon.phaseLabel} • Day ${moon.cycleDay}/${moon.cycleDays}`;

      if (moon.imageRef) {
        const file = this.plugin.resolveStoredFileRef(moon.imageRef);

        if (file) {
          const image = item.createEl("img", {
            cls: "time-timeline__moon-image"
          });
          image.src = this.plugin.app.vault.getResourcePath(file);
          image.alt = `${moon.name} — ${moon.phaseLabel}`;
          image.draggable = false;
          return;
        }
      }

      this.renderMoonFallback(item, moon);
    });
  }

  private renderMoonFallback(parent: HTMLElement, moon: MoonPhaseData): void {
    const fallback = parent.createDiv({ cls: "time-timeline__moon-fallback" });
    fallback.textContent = String(moon.phaseIndex + 1);

    if (moon.color) {
      fallback.style.backgroundColor = moon.color;
    }
  }

  private renderVerticalTimeline(
    root: HTMLElement,
    calendar: CalendarFile,
    items: TimelineRenderItem[],
    timelineStyle: ResolvedTimelineStyle
  ): void {
    const wrapper = root.createDiv({ cls: "tl-wrapper tl-cross-mode" });

    items.forEach((item) => {
	  this.renderCardRow(wrapper, item, timelineStyle, false);
    });
  }

  private renderHorizontalTimeline(
    root: HTMLElement,
    calendar: CalendarFile,
    items: TimelineRenderItem[],
    timelineStyle: ResolvedTimelineStyle
  ): void {
    if (timelineStyle.horizontalLaneLayout) {
      this.renderHorizontalLaneTimeline(root, items, timelineStyle);
      return;
    }

    const scroller = root.createDiv({ cls: "tl-h-scroller" });
    const wrapper = scroller.createDiv({ cls: "tl-h-content tl-horizontal tl-h-mixed" });

    const rendered: Array<{ el: HTMLElement; left: HorizontalEdge; right: HorizontalEdge }> = [];

    items.forEach((item) => {
      const rowEl = this.renderCardRow(wrapper, item, timelineStyle, true);
      rendered.push({
        el: rowEl,
        ...this.getHorizontalEdges(
          item,
          resolveTimelineItemStyle(item, timelineStyle)
        )
      });
    });

    for (let index = 0; index < rendered.length - 1; index += 1) {
      this.applyHorizontalJoin(
        { el: rendered[index].el, right: rendered[index].right },
        { el: rendered[index + 1].el, left: rendered[index + 1].left }
      );
    }
  }
  
  private renderHorizontalLaneTimeline(
    root: HTMLElement,
    items: TimelineRenderItem[],
    timelineStyle: ResolvedTimelineStyle
  ): void {
    const layout = buildTimelineLaneLayout(
      items.map((item) => ({
        value: item,
        start: item.start,
        end: item.end
      }))
    );

    const scroller = root.createDiv({
      cls: "tl-h-lanes-scroller"
    });
    const lanes = scroller.createDiv({
      cls: "tl-h-lanes"
    });

    const laneColumnWidth = Math.max(
      600,
      timelineStyle.cardWidth + 160
    );

    lanes.setCssProps({
      "--tl-h-lane-cols": String(Math.max(1, layout.columnCount)),
      "--tl-h-lane-rows": String(Math.max(1, layout.laneCount)),
      "--tl-h-lane-col-w": `${laneColumnWidth}px`
    });
	
    const renderedByLane = new Map<
      number,
      Array<{ column: number; columnSpan: number; el: HTMLElement; left: HorizontalEdge; right: HorizontalEdge }>
    >();

    layout.placements.forEach((placement) => {
      const itemStyle = resolveTimelineItemStyle(
        placement.value,
        timelineStyle
      );
      const row = this.renderCardRow(
        lanes,
        placement.value,
        itemStyle,
        true,
        true
      );

      row.style.setProperty(
        "grid-column-start",
        String(placement.column + 1),
        "important"
      );
      row.style.setProperty(
        "grid-column-end",
        `span ${placement.columnSpan}`,
        "important"
      );
      row.style.setProperty(
        "grid-row-start",
        String(placement.lane + 1),
        "important"
      );
	  
      const rendered = renderedByLane.get(placement.lane) ?? [];
      rendered.push({
        column: placement.column,
        columnSpan: placement.columnSpan,
        el: row,
        ...this.getHorizontalEdges(placement.value, itemStyle)
      });
      renderedByLane.set(placement.lane, rendered);
    });

    renderedByLane.forEach((items) => {
      items.sort((left, right) => left.column - right.column);

      for (let index = 0; index < items.length - 1; index += 1) {
        const left = items[index];
        const right = items[index + 1];

        if (
          !left ||
          !right ||
          left.column + left.columnSpan !== right.column
        ) {
          continue;
        }

        this.applyHorizontalJoin(left, right);
      }
    });
  }
  
  private renderGridTimeline(
    root: HTMLElement,
    calendar: CalendarFile,
    items: TimelineRenderItem[],
    timelineStyle: ResolvedTimelineStyle
  ): void {
    const layout = buildTimelineGridLayout(
      items.map((item) => ({
        value: item,
        start: item.start,
        end: item.end
      })),
      timelineStyle.gridRows
    );

    const scroller = root.createDiv({ cls: "tl-grid-scroller" });
    const grid = scroller.createDiv({ cls: "tl-grid-timeline" });

    grid.setCssProps({
      "--tl-grid-cols": String(Math.max(1, layout.columnCount)),
      "--tl-grid-rows": String(layout.rowCount),
      "--tl-grid-col-w": `${timelineStyle.gridTileWidth}px`,
      "--tl-grid-row-h": `${timelineStyle.gridTileHeight}px`
    });

    layout.placements.forEach((placement) => {
      const item = placement.value;
	  const itemStyle = resolveTimelineItemStyle(item, timelineStyle);
      const isRange = placement.isRange;
      const columnSpan = isRange
        ? Math.max(2, placement.columnSpan)
        : 1;
		
      const classes = [
        "time-timeline-grid__item",
        placement.isRange
          ? "time-timeline-grid__item--range"
          : "time-timeline-grid__item--single"
      ];

      if (itemStyle.colors.bg) {
        classes.push("has-custom-timeline-box-background");
      }

      const eventEl = grid.createDiv({
        cls: classes.join(" ")
      });

      eventEl.dataset.tlStartKey = String(ymdSortKey(item.start));
      eventEl.dataset.tlEndKey = String(ymdSortKey(item.end ?? item.start));

      eventEl.style.setProperty(
        "grid-column-start",
        String(placement.column + 1),
        "important"
      );
      eventEl.style.setProperty(
        "grid-column-end",
        `span ${columnSpan}`,
        "important"
      );
      eventEl.style.setProperty(
        "grid-row-start",
        String(placement.row + 1),
        "important"
      );

      const accentColor =
        itemStyle.colors.accent ??
        item.accentColor ??
        "var(--background-modifier-border)";

      eventEl.setCssProps({
        "--tl-bg": itemStyle.colors.bg ?? "var(--background-primary)",
        "--tl-accent": accentColor,
        "--tl-hover": itemStyle.colors.hover ?? "var(--interactive-accent)",
        "--tl-grid-media-w": `${timelineStyle.gridTileWidth}px`
      });

      if (isRange) {
        this.renderGridRangeCard(eventEl, item, itemStyle);
      } else {
        this.renderGridSingleCard(eventEl, item, itemStyle);
      }
    });
  }
  
  private renderVerticalGridTimeline(
    root: HTMLElement,
    items: TimelineRenderItem[],
    timelineStyle: ResolvedTimelineStyle
  ): void {
    const layout = buildVerticalTimelineGridLayout(
      items.map((item) => ({
        value: item,
        start: item.start,
        end: item.end
      })),
      timelineStyle.gridColumns
    );

    const scroller = root.createDiv({
      cls: "tl-vertical-grid-scroller"
    });
    const grid = scroller.createDiv({
      cls: "tl-vertical-grid-timeline"
    });

    grid.setCssProps({
      "--tl-v-grid-cols": String(layout.columnCount),
      "--tl-v-grid-rows": String(Math.max(1, layout.rowCount)),
      "--tl-v-grid-col-w": `${timelineStyle.gridTileWidth}px`,
      "--tl-v-grid-row-h": `${timelineStyle.gridTileHeight}px`
    });

    layout.placements.forEach((placement) => {
      const item = placement.value;
      const itemStyle = resolveTimelineItemStyle(item, timelineStyle);
      const classes = [
        "time-timeline-grid__item",
        "time-timeline-grid__item--vertical",
        placement.isRange
          ? "time-timeline-grid__item--range"
          : "time-timeline-grid__item--single"
      ];

      if (itemStyle.colors.bg) {
        classes.push("has-custom-timeline-box-background");
      }

      const eventEl = grid.createDiv({
        cls: classes.join(" ")
      });

      eventEl.dataset.tlStartKey = String(ymdSortKey(item.start));
      eventEl.dataset.tlEndKey = String(ymdSortKey(item.end ?? item.start));

      eventEl.style.setProperty(
        "grid-column-start",
        String(placement.column + 1),
        "important"
      );
      eventEl.style.setProperty(
        "grid-row-start",
        String(placement.row + 1),
        "important"
      );
      eventEl.style.setProperty(
        "grid-row-end",
        `span ${Math.max(1, placement.rowSpan)}`,
        "important"
      );

      const accentColor =
        itemStyle.colors.accent ??
        item.accentColor ??
        "var(--background-modifier-border)";

      eventEl.setCssProps({
        "--tl-bg": itemStyle.colors.bg ?? "var(--background-primary)",
        "--tl-accent": accentColor,
        "--tl-hover": itemStyle.colors.hover ?? "var(--interactive-accent)",
        "--tl-v-grid-media-h": `${timelineStyle.gridTileHeight}px`
      });

      if (placement.isRange) {
        this.renderGridRangeCard(eventEl, item, itemStyle);
      } else {
        this.renderGridSingleCard(eventEl, item, itemStyle);
      }
    });
  }

  private renderGridSingleCard(
    parent: HTMLElement,
    item: TimelineRenderItem,
    timelineStyle: ResolvedTimelineStyle
  ): void {
    const card = parent.createDiv({ cls: "time-timeline-grid__single-card" });
	
    if (!item.notePath) {
      this.attachContextMenu(card, item);
    }

    if (item.imageSrc) {
	  card.addClass("is-with-image");
      card.createEl("img", {
        cls: "time-timeline-grid__single-image",
        attr: {
          src: item.imageSrc,
          alt: item.title,
          loading: "lazy"
        }
      });
    } else {
      card.addClass("is-without-image");
      card.createDiv({
        cls: "time-timeline-grid__single-title",
        text: item.title
      });
    }

    const date = card.createDiv({
      cls: "time-timeline-grid__date-header",
      text: formatRangeLabel(item.calendar, item.start, undefined, timelineStyle)
    });

    if (timelineStyle.colors.date) {
      date.style.color = timelineStyle.colors.date;
    }

    card.title = `${item.title} • ${formatRangeLabel(
      item.calendar,
      item.start,
      item.end,
      timelineStyle
    )}`;

    const overlay = this.buildInteractiveOverlay(card, item.notePath ?? item.event.id, item.title);
    overlay.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      void this.openTimelineItem(item);
    });
    overlay.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      this.openItemContextMenu(event, item);
    });

    if (
      item.notePath &&
      (!timelineStyle.hoverPreviewImageOnly || Boolean(item.imageSrc))
    ) {
      this.attachHoverForAnchor(overlay, card, item.notePath);
    }
  }

  private renderGridRangeCard(
    parent: HTMLElement,
    item: TimelineRenderItem,
    timelineStyle: ResolvedTimelineStyle
  ): void {
    const card = parent.createDiv({ cls: "time-timeline-grid__range-card" });
    card.toggleClass("is-without-image", !item.imageSrc);
	card.toggleClass("is-without-note", !item.notePath);

    if (!item.notePath) {
      this.attachContextMenu(card, item);
    }
	
	let media: HTMLElement | null = null;

    if (item.imageSrc) {
      media = card.createDiv({ cls: "time-timeline-grid__range-media" });
      media.createEl("img", {
        cls: "time-timeline-grid__range-image",
        attr: {
          src: item.imageSrc,
          alt: item.title,
          loading: "lazy"
        }
      });
    }

    const body = card.createDiv({ cls: "time-timeline-grid__range-body" });
    const title = body.createEl("h3", {
      cls: "time-timeline-grid__range-title",
      text: item.title
    });
    const date = body.createDiv({
      cls: "time-timeline-grid__range-date",
      text: formatRangeLabel(item.calendar, item.start, item.end, timelineStyle)
    });
    const summary = body.createDiv({
      cls: "time-timeline-grid__range-summary",
      text: item.summary ?? ""
    });
    summary.setCssProps({
      "--tl-summary-lines": String(timelineStyle.maxSummaryLines)
    });

    if (item.summary) {
      syncTimelineSummaryLineClamp(
        summary,
        timelineStyle.maxSummaryLines
      );
    }

    if (timelineStyle.colors.title) {
      title.style.color = timelineStyle.colors.title;
    }
    if (timelineStyle.colors.date) {
      date.style.color = timelineStyle.colors.date;
    }

    if (item.notePath) {
      const addInteractiveOverlay = (
        parent: HTMLElement,
        enableHoverPreview: boolean
      ): void => {
        const overlay = this.buildInteractiveOverlay(
          parent,
          item.notePath!,
          item.title
        );

        overlay.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          void this.openTimelineItem(item);
        });
        overlay.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          this.openItemContextMenu(event, item);
        });

        if (enableHoverPreview) {
          this.attachHoverForAnchor(overlay, parent, item.notePath!);
        }
      };

      if (media) {
        addInteractiveOverlay(media, true);
      }

      addInteractiveOverlay(body, !timelineStyle.hoverPreviewImageOnly);
    }
  }

  private renderCardRow(
    parent: HTMLElement,
    item: TimelineRenderItem,
	timelineStyle: ResolvedTimelineStyle,
    horizontal: boolean,
    laneLayout = false
  ): HTMLElement {
    const itemStyle = resolveTimelineItemStyle(item, timelineStyle);
	const rowClasses = ["tl-row"];
    if (horizontal && !laneLayout) {
      rowClasses.push("tl-h-item");
    }
    if (laneLayout) {
      rowClasses.push("tl-h-lane-item");
    }
    if (itemStyle.align === "right") {
      rowClasses.push("tl-align-right");
    }
	
    if (itemStyle.colors.bg) {
      rowClasses.push("has-custom-timeline-box-background");
    }

    const row = parent.createDiv({ cls: rowClasses.join(" ") });
    row.dataset.tlStartKey = String(ymdSortKey(item.start));
    row.dataset.tlEndKey = String(ymdSortKey(item.end ?? item.start));

    const accentColor =
      itemStyle.colors.accent ??
      item.accentColor ??
      "var(--background-modifier-border)";

    row.setCssProps({
      "--tl-side-gap-left": horizontal
        ? "0px"
        : `${itemStyle.sideGapLeft}px`,
      "--tl-side-gap-right": horizontal
        ? "0px"
        : `${itemStyle.sideGapRight}px`,
      "--tl-bg": itemStyle.colors.bg ?? "var(--background-primary)",
      "--tl-accent": accentColor,
      "--tl-hover": itemStyle.colors.hover ?? "var(--interactive-accent)"
    });

    const grid = row.createDiv({ cls: `tl-grid ${item.imageSrc ? "has-media" : "no-media"}` });
    grid.setCssProps({
      "--tl-media-w": `${itemStyle.cardWidth}px`
    });

    let media: HTMLElement | null = null;

    if (item.imageSrc) {
      media = grid.createDiv({ cls: "tl-media time-timeline__media-frame" });
      media.setCssProps({
        "--time-tl-media-h": `${itemStyle.cardHeight}px`
      });

      media.createEl("img", {
		cls: "time-timeline__media-image",
        attr: {
          src: item.imageSrc,
          alt: item.title,
          loading: "lazy"
        }
      });
    }

    const box = grid.createDiv({
      cls: [
        "tl-box",
        "callout",
        "time-timeline__box",
        item.imageSrc ? "has-media" : "no-media",
        !item.notePath ? "is-without-note" : ""
      ].filter(Boolean).join(" ")
    });

    box.setCssProps({
      "--time-tl-box-h": `${itemStyle.boxHeight}px`,
      "--tl-bg": itemStyle.colors.bg ?? "var(--background-primary)",
      "--tl-accent": accentColor,
      "--tl-hover": itemStyle.colors.hover ?? "var(--interactive-accent)"
    });

    const titleEl = box.createEl("h1", {
      cls: "tl-title tl-title-colored",
      text: item.title
    });

    const dateEl = box.createEl("h4", {
      cls: "tl-date tl-date-colored",
      text: formatRangeLabel(item.calendar, item.start, item.end, timelineStyle)
    });

    const summaryEl = box.createDiv({ cls: "tl-summary tl-clamp time-timeline__summary" });
    summaryEl.setCssProps({
      "--tl-summary-lines": String(itemStyle.maxSummaryLines)
    });
    summaryEl.textContent = item.summary ?? "";

    if (item.summary) {
      syncTimelineSummaryLineClamp(
        summaryEl,
        itemStyle.maxSummaryLines
      );
    }

    if (itemStyle.colors.title) {
      titleEl.style.color = itemStyle.colors.title;
    }
    if (itemStyle.colors.date) {
      dateEl.style.color = itemStyle.colors.date;
    }

    const clickTarget = item.notePath ? item.notePath : item.event.id;

    if (media) {
      const overlay = this.buildInteractiveOverlay(media, clickTarget, item.title);
      overlay.addEventListener("click", (evt) => {
        evt.preventDefault();
        evt.stopPropagation();
        void this.openTimelineItem(item);
      });
      overlay.addEventListener("contextmenu", (evt) => {
        evt.preventDefault();
        this.openItemContextMenu(evt, item);
      });

      if (item.notePath) {
        this.attachHoverForAnchor(overlay, media, item.notePath);
      }
    }
	
    if (!item.notePath) {
      this.attachContextMenu(box, item);
    }

    if (item.notePath) {
      const boxOverlay = this.buildInteractiveOverlay(
        box,
        clickTarget,
        item.title
      );
      boxOverlay.addEventListener("click", (evt) => {
        evt.preventDefault();
        evt.stopPropagation();
        void this.openTimelineItem(item);
      });
      boxOverlay.addEventListener("contextmenu", (evt) => {
        evt.preventDefault();
        this.openItemContextMenu(evt, item);
      });

      if (!itemStyle.hoverPreviewImageOnly) {
        this.attachHoverForAnchor(boxOverlay, box, item.notePath);
      }
    }

    return row;
  }
  
  private attachContextMenu(
    element: HTMLElement,
    item: TimelineRenderItem
  ): void {
    element.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.openItemContextMenu(event, item);
    });
  }

  private buildInteractiveOverlay(
    parent: HTMLElement,
    href: string,
    ariaLabel: string
  ): HTMLAnchorElement {
    return parent.createEl("a", {
      cls: "internal-link tl-hover-anchor",
      attr: {
        href,
        "data-href": href,
        "aria-label": ariaLabel
      }
    });
  }

  private async openTimelineItem(item: TimelineRenderItem): Promise<void> {
    if (item.notePath) {
      await this.plugin.openStoredNoteRef(item.notePath);
      return;
    }

    await this.plugin.updateActiveCalendarState({
      cursorDate: { ...item.start }
    });
    await this.plugin.activateDayView();
  }

  private openItemContextMenu(
    event: MouseEvent,
    item: TimelineRenderItem
  ): void {
    const menu = new Menu();

    if (item.notePath) {
      menu.addItem((entry) =>
        entry.setTitle("Open linked note").setIcon("file-text").onClick(() => {
          void this.plugin.openStoredNoteRef(item.notePath!);
        })
      );
    }

    menu.addItem((entry) =>
      entry.setTitle("Open day view").setIcon("sun").onClick(() => {
        void (async () => {
          await this.plugin.updateActiveCalendarState({
            cursorDate: { ...item.start }
          });
          await this.plugin.activateDayView();
        })();
      })
    );

    menu.addItem((entry) =>
      entry.setTitle("Edit event").setIcon("pencil").onClick(() => {
        void this.plugin.activateEventEditorForEvent(
          item.calendar.id,
          item.start.year,
          item.event.id
        );
      })
    );
	
    menu.addItem((entry) =>
      entry.setTitle("Delete event").setIcon("trash-2").onClick(() => {
        void (async () => {
          const deleteMode = await chooseDeleteEventMode(this.plugin.app, {
            title: "Delete event",
            eventTitle: item.title,
            occurrenceLabel: formatRangeLabel(
              item.calendar,
              item.start,
              item.end,
              resolveTimelineStyle(item.calendar)
            ),
            recurring: Boolean(item.event.recurrence)
          });

          if (!deleteMode) {
            return;
          }

          await this.plugin.deleteEventById(
            item.calendar.id,
            item.start.year,
            item.event.id,
            deleteMode,
            item.start
          );
        })();
      })
    );

    menu.showAtMouseEvent(event);
  }

  private getHorizontalEdges(
    item: TimelineRenderItem,
    timelineStyle: ResolvedTimelineStyle
  ): { left: HorizontalEdge; right: HorizontalEdge } {
    if (!item.imageSrc) {
      return { left: "box", right: "box" };
    }

    if (timelineStyle.align === "right") {
      return { left: "box", right: "media" };
    }

    return { left: "media", right: "box" };
  }

  private applyHorizontalJoin(
    left: { el: HTMLElement; right: HorizontalEdge },
    right: { el: HTMLElement; left: HorizontalEdge }
  ): void {
    if (left.right === "box") {
      left.el.addClass("tl-h-join-right-box");
    }
    if (right.left === "box") {
      right.el.addClass("tl-h-join-left-box");
    }
  }

  private attachHoverForAnchor(
    anchorEl: HTMLElement,
    hoverParent: HTMLElement,
    filePath: string
  ): void {
    const makeForcedHoverEvent = (evt?: MouseEvent | TouchEvent): MouseEvent | TouchEvent => {
      if (evt && typeof TouchEvent !== "undefined" && evt instanceof TouchEvent) {
        return evt;
      }

      const mouseEvent = evt instanceof MouseEvent ? evt : undefined;
      const ownerDocument = getDocumentFor(anchorEl);
      const view = ownerDocument.defaultView ?? window;

      return new view.MouseEvent("mousemove", {
        bubbles: true,
        cancelable: true,
        clientX: mouseEvent?.clientX ?? 0,
        clientY: mouseEvent?.clientY ?? 0,
        screenX: mouseEvent?.screenX ?? 0,
        screenY: mouseEvent?.screenY ?? 0,
        ctrlKey: true,
        metaKey: true,
        shiftKey: mouseEvent?.shiftKey ?? false,
        altKey: mouseEvent?.altKey ?? false
      });
    };

    const workspaceLike = this.app.workspace as unknown as {
      trigger?: (
        name: string,
        data: {
          event: MouseEvent | TouchEvent;
          source: string;
          hoverParent: HTMLElement;
          targetEl: HTMLElement;
          linktext: string;
          sourcePath: string;
        }
      ) => void;
    };

    const openPopover = (evt?: MouseEvent | TouchEvent) => {
      if (typeof workspaceLike.trigger !== "function") {
        return;
      }

      workspaceLike.trigger("hover-link", {
        event: makeForcedHoverEvent(evt),
        source: "ttrpg-tools-time",
        hoverParent,
        targetEl: anchorEl,
        linktext: filePath,
        sourcePath: filePath
      });
    };

    anchorEl.addEventListener("mouseenter", (evt) => openPopover(evt));

    let timer: number | null = null;

    anchorEl.addEventListener(
      "touchstart",
      (evt) => {
        timer = window.setTimeout(() => openPopover(evt), 350);
      },
      { passive: true }
    );

    const clearTouchTimer = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    };

    for (const eventName of ["touchend", "touchmove", "touchcancel"] as const) {
      anchorEl.addEventListener(eventName, clearTouchTimer, { passive: true });
    }
  }

  private jumpContainerToDate(
    containerEl: HTMLElement,
    date: FantasyDate,
    selector: string
  ): boolean {
    const targetKey = ymdSortKey(date);
    const rows = Array.from(containerEl.querySelectorAll<HTMLElement>(selector));

    let exact: HTMLElement | null = null;
    let nextAfter: { key: number; el: HTMLElement } | null = null;
    let lastBefore: { key: number; el: HTMLElement } | null = null;

    for (const row of rows) {
      const startKeyRaw = row.dataset.tlStartKey;
      if (!startKeyRaw) {
        continue;
      }

      const startKey = Number(startKeyRaw);
      if (!Number.isFinite(startKey)) {
        continue;
      }

      const endKeyRaw = row.dataset.tlEndKey;
      const endKey = endKeyRaw ? Number(endKeyRaw) : startKey;
      const rangeEnd = Number.isFinite(endKey) ? endKey : startKey;

      if (targetKey >= startKey && targetKey <= rangeEnd) {
        exact = row;
        break;
      }

      if (startKey >= targetKey) {
        if (!nextAfter || startKey < nextAfter.key) {
          nextAfter = { key: startKey, el: row };
        }
      } else if (!lastBefore || startKey > lastBefore.key) {
        lastBefore = { key: startKey, el: row };
      }
    }

    const target = exact ?? nextAfter?.el ?? lastBefore?.el;
    if (!target) {
      return false;
    }

    try {
      target.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
    } catch {
      target.scrollIntoView();
    }

    return true;
  }
}

export class TimeTimelineFilterView extends ItemView {
  private renderToken = 0;
  private scrollSnapshot: TimelineFilterScrollSnapshot | null = null;
  private monthSelectorOpen = false;

  constructor(leaf: WorkspaceLeaf, private readonly plugin: TtrpgToolsTimePlugin) {
    super(leaf);
  }

  getViewType(): string {
    return TIMELINE_FILTER_VIEW_TYPE;
  }

  getDisplayText(): string {
    return "Timeline filters";
  }

  getIcon(): string {
    return "tags";
  }

  onOpen(): Promise<void> {
    void this.refresh();
	return Promise.resolve();
  }

  onClose(): Promise<void> {
    return Promise.resolve();
  }

  refresh(): void {
    const previousContent = this.contentEl.querySelector<HTMLElement>(
      ".time-tag-filter__content"
    );

    this.scrollSnapshot =
      previousContent
        ? captureTimelineFilterScroll(previousContent)
        : this.scrollSnapshot;
    clearEl(this.contentEl);
    this.contentEl.addClass("time-tag-filter-view");
    void this.render();
  }

  private async render(): Promise<void> {
    const token = ++this.renderToken;
    const root = this.contentEl.createDiv({ cls: "time-tag-filter" });
    const calendar = this.plugin.activeCalendar;

    if (!calendar) {
      const empty = root.createDiv({ cls: "time-calendar__empty" });
      empty.createEl("h2", { text: "No calendar loaded" });
      empty.createEl("p", { text: "Load or create a calendar first." });
      return;
    }

    const allCalendars = await this.plugin.listCalendars();
    const linkedCalendarIds = new Set(calendar.linkedCalendarIds);
    const selectedCalendarIds = new Set([
      calendar.id,
      ...this.plugin.getTimelineAdditionalCalendarIds()
    ]);
    const selectedCalendars = allCalendars.filter(
      (candidate) =>
        candidate.id === calendar.id ||
        (linkedCalendarIds.has(candidate.id) &&
          selectedCalendarIds.has(candidate.id))
    );

    const [tagInfos, eventGroups] = await Promise.all([
      loadLinkedTagInfos(this.plugin, [calendar]),
      Promise.all(
        selectedCalendars.map(async (candidate) => ({
          calendar: candidate,
          events: await this.plugin.loadTimelineEvents(candidate.id)
        }))
      )
    ]);

    if (token !== this.renderToken) {
      return;
    }

    const filterSnapshot = this.plugin.getTimelineTagFilterSnapshot();
    const eventsMatchingTags = applyEventTagFilter(
      eventGroups.flatMap((group) => group.events),
      filterSnapshot
    );
    const dateAvailability = buildTimelineDateAvailability(eventsMatchingTags);
    const eraInfos = buildTimelineEraInfos(selectedCalendars, eventsMatchingTags);
    const epochInfos = buildTimelineEpochInfos(
      selectedCalendars,
      eventsMatchingTags
    );
    const filterSettings = resolveTimelineFilterPaneSettings(calendar);

    const panel = root.createDiv({ cls: "time-tag-filter__panel" });
    const content = panel.createDiv({ cls: "time-tag-filter__content" });

    const linkedCalendars = allCalendars.filter((candidate) =>
      linkedCalendarIds.has(candidate.id)
    );

    if (linkedCalendars.length > 0) {
      const calendarGroup = content.createDiv({
        cls: "time-tag-filter__group"
      });
      calendarGroup.dataset.timeFilterAnchor = "calendars";
	  calendarGroup.createEl("h3", {
        cls: "time-tag-filter__group-title",
        text: "Calendars"
      });

      const calendarChips = calendarGroup.createDiv({
        cls: "time-tag-filter__chips"
      });

      linkedCalendars.forEach((candidate, index) => {
        const color = TIMELINE_CALENDAR_COLORS[
          index % TIMELINE_CALENDAR_COLORS.length
        ] ?? "#d46b65";
        const button = calendarChips.createEl("button", {
          cls: "time-tag-filter__button time-timeline-calendar-filter__button",
          text: candidate.name
        });
        button.type = "button";
        button.title = this.plugin.isTimelineCalendarIncluded(candidate.id)
          ? `Hide ${candidate.name} from timeline`
          : `Add ${candidate.name} to timeline`;

        applyTagButtonState(
          button,
          color,
          this.plugin.isTimelineCalendarIncluded(candidate.id),
          false
        );

        button.addEventListener("click", () => {
          this.plugin.toggleTimelineCalendar(candidate.id);
        });
      });
    }

    const toolbar = content.createDiv({ cls: "time-tag-filter__toolbar" });

    createActionButton(
      toolbar,
      "Any tag",
      () => {
        this.plugin.setTimelineTagMatchMode("any");
      },
      filterSnapshot.tagMatch === "any"
    );

    createActionButton(
      toolbar,
      "All tags",
      () => {
        this.plugin.setTimelineTagMatchMode("all");
      },
      filterSnapshot.tagMatch === "all"
    );

    createActionButton(toolbar, "Clear filters", () => {
      this.plugin.clearTimelineFilters();
    });

    const renderDates = () => {
      if (!filterSettings.showYears) {
        return;
      }

      this.renderDateFilters(
        content,
        calendar,
        dateAvailability,
        filterSnapshot.year,
        filterSnapshot.monthIndices,
        filterSettings.yearSelectorMode,
        filterSettings.monthSelectorMode,
        filterSettings.showMonths
      );
    };
	
    const renderEras = () => {
      if (!filterSettings.showEras) {
        return;
      }

      this.renderEraFilters(
        content,
        eraInfos,
        filterSnapshot.eraRefs ?? []
      );
    };
	
    const renderEpochs = () => {
      if (!filterSettings.showEpochs) {
        return;
      }

      this.renderEpochFilters(
        content,
        epochInfos,
        filterSnapshot.epochRefs ?? []
      );
    };

    const renderTags = () => {
      this.renderTagFilters(content, tagInfos, filterSnapshot);
    };

    if (filterSettings.contentOrder === "tags-first") {
      renderTags();
      renderDates();
	  renderEras();
	  renderEpochs();
    } else {
      renderDates();
	  renderEras();
      renderTags();
	  renderEpochs();
    }

    this.restoreContentScroll(content, token);
  }

  private renderDateFilters(
    parent: HTMLElement,
    calendar: CalendarFile,
    availability: TimelineDateAvailability,
    selectedYear: number | undefined,
    selectedMonthIndices: number[] | undefined,
    yearSelectorMode: TimelineFilterDateSelectorMode,
    monthSelectorMode: TimelineFilterDateSelectorMode,
    showMonths: boolean
  ): void {
    if (availability.years.length === 0) {
      return;
    }

    const onlyAvailableYear =
      availability.years.length === 1
        ? availability.years[0] ?? null
        : null;

    if (availability.years.length > 1) {
      const yearGroup = parent.createDiv({
        cls: "time-tag-filter__group"
      });
      yearGroup.dataset.timeFilterAnchor = "years";
	  yearGroup.createEl("h3", {
        cls: "time-tag-filter__group-title",
        text: "Years"
      });

      this.renderDateSelector(
        yearGroup,
        yearSelectorMode,
        availability.years.map((year) => ({
          value: String(year),
          label: formatYearLabel(calendar.definition, year, "compact"),
          selected: selectedYear === year,
          onChoose: () => {
            this.plugin.setTimelineDateFilter(
              selectedYear === year ? null : year,
              []
            );
          }
        })),
        "All years",
        selectedYear !== undefined ? String(selectedYear) : "",
        () => this.plugin.setTimelineDateFilter(null, null)
      );
    }

    if (!showMonths) {
      return;
    }

    const monthYear = selectedYear ?? onlyAvailableYear;
    if (monthYear === null || monthYear === undefined) {
      return;
    }

    const monthIndices = availability.monthsByYear.get(monthYear) ?? [];
    if (monthIndices.length === 0) {
      return;
    }

    const monthGroup = parent.createDiv({
      cls: "time-tag-filter__group"
    });
    monthGroup.dataset.timeFilterAnchor = "months";
	monthGroup.createEl("h3", {
      cls: "time-tag-filter__group-title",
      text: `Months • ${formatYearLabel(calendar.definition, monthYear, "compact")}`
    });

    const entries = monthIndices.map((monthIndex) => ({
      value: String(monthIndex),
      label: getMonth(calendar.definition, monthIndex, monthYear).name,
      selected: selectedMonthIndices?.includes(monthIndex) ?? false,
      onChoose: () => {
        this.plugin.toggleTimelineMonthFilter(monthYear, monthIndex);
      },
      onContextChoose: () => {
        this.plugin.selectTimelineMonthFilter(monthYear, monthIndex);
      },
      contextTitle: "Right-click: show only this month"
    }));

    if (monthSelectorMode === "dropdown") {
      this.renderCollapsibleMonthSelector(monthGroup, entries);
      return;
    }

    this.renderDateSelector(
      monthGroup,
      "buttons",
      entries,
      "",
      "",
      () => undefined
    );
  }
  
  private renderEraFilters(
    parent: HTMLElement,
    eraInfos: TimelineEraInfo[],
    selectedEraRefs: string[]
  ): void {
    if (eraInfos.length === 0) {
      return;
    }

    const selected = new Set(selectedEraRefs);
    const group = parent.createDiv({
      cls: "time-tag-filter__group"
    });
    group.dataset.timeFilterAnchor = "eras";

    group.createEl("h3", {
      cls: "time-tag-filter__group-title",
      text: "Eras"
    });

    const chips = group.createDiv({
      cls: "time-tag-filter__chips"
    });

    eraInfos.forEach((era) => {
      const button = chips.createEl("button", {
        cls: "time-tag-filter__button time-timeline-era-filter__button",
        text: era.label
      });
      button.type = "button";
      button.title = selected.has(era.eraRef)
        ? `Remove ${era.label} filter`
        : `Filter timeline by ${era.label}`;

      applyTagButtonState(
        button,
        era.color,
        selected.has(era.eraRef),
        false
      );

      button.addEventListener("click", () => {
        this.plugin.toggleTimelineEra(era.eraRef);
      });
    });
  }
  
  private renderEpochFilters(
    parent: HTMLElement,
    epochInfos: TimelineEpochInfo[],
    selectedEpochRefs: string[]
  ): void {
    if (epochInfos.length === 0) {
      return;
    }

    const selected = new Set(selectedEpochRefs);
    const group = parent.createDiv({
      cls: "time-tag-filter__group"
    });
    group.dataset.timeFilterAnchor = "epochs";

    group.createEl("h3", {
      cls: "time-tag-filter__group-title",
      text: "Epochs"
    });

    const chips = group.createDiv({
      cls: "time-tag-filter__chips"
    });

    epochInfos.forEach((epoch) => {
      const button = chips.createEl("button", {
        cls: "time-tag-filter__button time-timeline-epoch-filter__button",
        text: epoch.label
      });
      button.type = "button";

      applyTagButtonState(
        button,
        epoch.color,
        selected.has(epoch.epochRef),
        false
      );

      button.addEventListener("click", () => {
        this.plugin.toggleTimelineEpoch(epoch.epochRef);
      });
    });
  }
  
  private renderTagFilters(
    parent: HTMLElement,
    tagInfos: TimelineTagInfo[],
    filterSnapshot: {
      include: string[];
      exclude: string[];
    }
  ): void {
    if (tagInfos.length === 0) {
      const empty = parent.createDiv({
        cls: "time-calendar__empty"
      });
      empty.dataset.timeFilterAnchor = "tags-empty";
      empty.createEl("h2", { text: "No linked tags available" });
      empty.createEl("p", {
        text: "No linked tags are available. Date filters can still be used when events exist."
      });
      return;
    }

    const included = new Set(filterSnapshot.include);
    const excluded = new Set(filterSnapshot.exclude);

    groupTagsByPack(tagInfos).forEach((group) => {
      const groupEl = parent.createDiv({
        cls: "time-tag-filter__group"
      });
      groupEl.dataset.timeFilterAnchor = `tag:${group.packId}`;

      groupEl.createEl("h3", {
        cls: "time-tag-filter__group-title",
        text: group.packName
      });

      const chips = groupEl.createDiv({
        cls: "time-tag-filter__chips"
      });

      group.tags.forEach((tag) => {
        const button = chips.createEl("button", {
          cls: "time-tag-filter__button",
          text: tag.tagName
        });

        button.type = "button";
        button.style.setProperty("--time-tag-color", tag.color);
        button.title = buildTagButtonTitle(
          tag,
          included.has(tag.tagRef),
          excluded.has(tag.tagRef)
        );

        applyTagButtonState(
          button,
          tag.color,
          included.has(tag.tagRef),
          excluded.has(tag.tagRef)
        );

        let clickTimer: number | null = null;

        button.addEventListener("click", () => {
          if (clickTimer !== null) {
            window.clearTimeout(clickTimer);
          }

          clickTimer = window.setTimeout(() => {
            clickTimer = null;
            this.plugin.toggleTimelineIncludedTag(tag.tagRef);
          }, 220);
        });

        button.addEventListener("dblclick", (event) => {
          event.preventDefault();
          event.stopPropagation();

          if (clickTimer !== null) {
            window.clearTimeout(clickTimer);
            clickTimer = null;
          }

          this.plugin.toggleTimelineExcludedTag(tag.tagRef);
        });
      });
    });
  }

  private renderDateSelector(
    parent: HTMLElement,
    mode: TimelineFilterDateSelectorMode,
    entries: Array<{
      value: string;
      label: string;
      selected: boolean;
      onChoose: () => void;
      onContextChoose?: () => void;
      contextTitle?: string;
    }>,
    emptyLabel: string,
    selectedValue: string,
    onClear: () => void
  ): void {
    if (mode === "dropdown") {
      const field = parent.createDiv({
        cls: "time-timeline-filter__select-field"
      });
      const select = field.createEl("select", {
        cls: "time-timeline-filter__select"
      });

      select.createEl("option", {
        text: emptyLabel,
        value: ""
      });

      entries.forEach((entry) => {
        select.createEl("option", {
          text: entry.label,
          value: entry.value
        });
      });

      select.value = selectedValue;
      select.addEventListener("change", () => {
        if (select.value.length === 0) {
          onClear();
          return;
        }

        entries.find((entry) => entry.value === select.value)?.onChoose();
      });
      return;
    }

    const chips = parent.createDiv({ cls: "time-tag-filter__chips" });

    entries.forEach((entry) => {
      const button = chips.createEl("button", {
        cls: "time-tag-filter__button time-timeline-date-filter__button",
        text: entry.label
      });
      button.type = "button";
      button.title =
        entry.selected
          ? `Clear ${entry.label} filter${entry.contextTitle ? ` • ${entry.contextTitle}` : ""}`
          : `Filter timeline by ${entry.label}${entry.contextTitle ? ` • ${entry.contextTitle}` : ""}`;

      applyDateFilterButtonState(button, entry.selected);
      button.addEventListener("click", entry.onChoose);

      if (entry.onContextChoose) {
        button.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          event.stopPropagation();
          entry.onContextChoose?.();
        });
      }
    });
  }
  
  private renderCollapsibleMonthSelector(
    parent: HTMLElement,
    entries: Array<{
      value: string;
      label: string;
      selected: boolean;
      onChoose: () => void;
      onContextChoose?: () => void;
      contextTitle?: string;
    }>
  ): void {
    const selectedEntries = entries.filter((entry) => entry.selected);
    const summaryText =
      selectedEntries.length === 0
        ? "Select months"
        : selectedEntries.length === 1
          ? selectedEntries[0]?.label ?? "1 month selected"
          : `${selectedEntries.length} months selected`;

    const selector = parent.createEl("details", {
      cls: "time-timeline-filter__multi-select"
    });
    selector.open = this.monthSelectorOpen;
    selector.addEventListener("toggle", () => {
      this.monthSelectorOpen = selector.open;
    });

	selector.createEl("summary", {
      cls: "time-timeline-filter__multi-select-summary",
      text: summaryText
    });

    const options = selector.createDiv({
      cls: "time-timeline-filter__multi-select-options"
    });

    entries.forEach((entry) => {
      const button = options.createEl("button", {
        cls: "time-tag-filter__button time-timeline-date-filter__button",
        text: entry.label
      });
      button.type = "button";
      button.title =
        entry.selected
          ? `Clear ${entry.label} filter • Right-click: show only this month`
          : `Filter timeline by ${entry.label} • Right-click: show only this month`;

      applyDateFilterButtonState(button, entry.selected);
      button.addEventListener("click", entry.onChoose);

      if (entry.onContextChoose) {
        button.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          event.stopPropagation();
          entry.onContextChoose?.();
        });
      }
    });
  }

  private restoreContentScroll(content: HTMLElement, token: number): void {
    const snapshot = this.scrollSnapshot;

    if (!snapshot) {
      return;
    }

    const restore = () => {
      if (token !== this.renderToken || !content.isConnected) {
        return;
      }

      const maxScrollTop = Math.max(
        0,
        content.scrollHeight - content.clientHeight
      );
      content.scrollTop = Math.min(snapshot.top, maxScrollTop);

      if (!snapshot.anchor) {
        return;
      }

      const anchor = Array.from(
        content.querySelectorAll<HTMLElement>("[data-time-filter-anchor]")
      ).find(
        (candidate) =>
          candidate.dataset.timeFilterAnchor === snapshot.anchor?.key
      );

      if (!anchor) {
        return;
      }

      const contentTop = content.getBoundingClientRect().top;
      const anchorTop = anchor.getBoundingClientRect().top;
      const delta = anchorTop - contentTop - snapshot.anchor.offset;

      content.scrollTop = Math.min(
        maxScrollTop,
        Math.max(0, content.scrollTop + delta)
      );
    };

    restore();

    const view = content.ownerDocument.defaultView;
    if (view) {
      view.requestAnimationFrame(() => {
        restore();
        view.requestAnimationFrame(() => {
          restore();
        });
      });

      view.setTimeout(restore, 0);
    }
  } 
}

function buildTimelineRenderItem(
  plugin: TtrpgToolsTimePlugin,
  calendar: CalendarFile,
  event: CalendarEventDefinition,
  tagInfoByRef: Map<string, TimelineTagInfo>
): TimelineRenderItem {
  const accentTag = event.tagRefs.find((tagRef) => tagInfoByRef.has(tagRef));
  const accentColor = event.color ?? (accentTag ? tagInfoByRef.get(accentTag)?.color : undefined);
  const era = getEraForDate(calendar.definition, event.date);
  const epoch = getEpochForDate(calendar.definition, event.date);

  return {
    event,
	calendar,
    title: event.title,
    summary: normalizeSummary(event.description),
    imageSrc: resolveImageSrc(plugin, event),
    notePath: resolveNotePath(plugin, event),
    start: { ...event.date },
    end: event.endDate ? { ...event.endDate } : undefined,
    tagRefs: [...event.tagRefs],
	eraRef: era ? buildTimelineEraRef(calendar.id, era.id) : undefined,
	epochRef: epoch ? buildTimelineEpochRef(calendar.id, epoch.id) : undefined,
    accentColor
  };
}

async function loadLinkedTagInfos(
  plugin: TtrpgToolsTimePlugin,
  calendars: CalendarFile[]
): Promise<TimelineTagInfo[]> {
  const packs = await plugin.listTagPacks();
  const linkedPackIds = new Set(
    calendars.flatMap((calendar) => calendar.linkedTagPackIds)
  );

  return packs
    .filter((pack) => linkedPackIds.has(pack.id))
    .sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: "base" }))
    .flatMap((pack) => mapTagsForPack(pack));
}

function mapTagsForPack(pack: TagPackFile): TimelineTagInfo[] {
  return pack.tags
    .map((tag) => ({
      packId: pack.id,
      packName: pack.name,
      tagId: tag.id,
      tagName: tag.name,
      tagRef: `${pack.id}:${tag.id}`,
      color: normalizeColor(tag.color)
    }))
    .sort((left, right) => left.tagName.localeCompare(right.tagName, undefined, { sensitivity: "base" }));
}

function groupTagsByPack(tagInfos: TimelineTagInfo[]): Array<{ packId: string; packName: string; tags: TimelineTagInfo[] }> {
  const groups = new Map<string, { packId: string; packName: string; tags: TimelineTagInfo[] }>();

  tagInfos.forEach((tag) => {
    const existing = groups.get(tag.packId);
    if (existing) {
      existing.tags.push(tag);
      return;
    }

    groups.set(tag.packId, {
      packId: tag.packId,
      packName: tag.packName,
      tags: [tag]
    });
  });

  return [...groups.values()];
}

function applyTimelineTagFilter(
  items: TimelineRenderItem[],
  filters: {
    include: string[];
    exclude: string[];
    tagMatch: "any" | "all";
  }
): TimelineRenderItem[] {
  const included = new Set(filters.include);
  const excluded = new Set(filters.exclude);

  return items.filter((item) => {
    if (item.tagRefs.some((tagRef) => excluded.has(tagRef))) {
      return false;
    }

    if (included.size === 0) {
      return true;
    }

    return filters.tagMatch === "all"
      ? [...included].every((tagRef) => item.tagRefs.includes(tagRef))
      : item.tagRefs.some((tagRef) => included.has(tagRef));
  });
}

function applyTimelineDateFilter(
  items: TimelineRenderItem[],
  filters: {
    year?: number;
    monthIndices?: number[];
  }
): TimelineRenderItem[] {
  return items.filter((item) => {
    if (filters.year !== undefined && item.start.year !== filters.year) {
      return false;
    }

    if (
      filters.monthIndices !== undefined &&
      !filters.monthIndices.includes(item.start.monthIndex)
    ) {
      return false;
    }

    return true;
  });
}

function applyTimelineEraFilter(
  items: TimelineRenderItem[],
  filters: { eraRefs?: string[] }
): TimelineRenderItem[] {
  const selected = new Set(filters.eraRefs ?? []);

  if (selected.size === 0) {
    return items;
  }

  return items.filter(
    (item) => item.eraRef !== undefined && selected.has(item.eraRef)
  );
}

function applyTimelineEpochFilter(
  items: TimelineRenderItem[],
  filters: { epochRefs?: string[] }
): TimelineRenderItem[] {
  const selected = new Set(filters.epochRefs ?? []);

  if (selected.size === 0) {
    return items;
  }

  return items.filter(
    (item) => item.epochRef !== undefined && selected.has(item.epochRef)
  );
}

function applyEventTagFilter(
  events: CalendarEventDefinition[],
  filters: {
    include: string[];
    exclude: string[];
	tagMatch: "any" | "all";
  }
): CalendarEventDefinition[] {
  const included = new Set(filters.include);
  const excluded = new Set(filters.exclude);

  return events.filter((event) => {
    if (event.tagRefs.some((tagRef) => excluded.has(tagRef))) {
      return false;
    }

    if (included.size === 0) {
      return true;
    }

    return filters.tagMatch === "all"
      ? [...included].every((tagRef) => event.tagRefs.includes(tagRef))
      : event.tagRefs.some((tagRef) => included.has(tagRef));
  });
}

type TimelineDateAvailability = {
  years: number[];
  monthsByYear: Map<number, number[]>;
};

function buildTimelineDateAvailability(
  events: CalendarEventDefinition[]
): TimelineDateAvailability {
  const monthsByYear = new Map<number, Set<number>>();

  events.forEach((event) => {
    const months = monthsByYear.get(event.date.year) ?? new Set<number>();
    months.add(event.date.monthIndex);
    monthsByYear.set(event.date.year, months);
  });

  return {
    years: [...monthsByYear.keys()].sort((left, right) => left - right),
    monthsByYear: new Map(
      [...monthsByYear.entries()].map(([year, months]) => [
        year,
        [...months].sort((left, right) => left - right)
      ])
    )
  };
}

function buildTimelineEraInfos(
  calendars: CalendarFile[],
  events: CalendarEventDefinition[]
): TimelineEraInfo[] {
  const calendarById = new Map(
    calendars.map((calendar) => [calendar.id, calendar] as const)
  );
  const colorByCalendarId = new Map(
    calendars.map((calendar, index) => [
      calendar.id,
      TIMELINE_CALENDAR_COLORS[index % TIMELINE_CALENDAR_COLORS.length] ??
        "#d46b65"
    ] as const)
  );
  const byRef = new Map<string, TimelineEraInfo>();

  events.forEach((event) => {
    const eventCalendar = calendarById.get(event.calendarId);
    if (!eventCalendar) {
      return;
    }

    const era = getEraForDate(eventCalendar.definition, event.date);
    if (!era) {
      return;
    }

    const eraRef = buildTimelineEraRef(eventCalendar.id, era.id);

    if (byRef.has(eraRef)) {
      return;
    }

    const eraLabel = era.shortName === era.name
      ? era.name
      : `${era.shortName} — ${era.name}`;

    byRef.set(eraRef, {
      eraRef,
      calendarId: eventCalendar.id,
      calendarName: eventCalendar.name,
      label:
        calendars.length > 1
          ? `${eraLabel} (${eventCalendar.name})`
          : eraLabel,
      color: colorByCalendarId.get(eventCalendar.id) ?? "#d46b65"
    });
  });

  return [...byRef.values()].sort((left, right) => {
    const calendarComparison = left.calendarName.localeCompare(
      right.calendarName,
      undefined,
      { sensitivity: "base" }
    );

    return calendarComparison !== 0
      ? calendarComparison
      : left.label.localeCompare(right.label, undefined, {
          sensitivity: "base"
        });
  });
}

function buildTimelineEpochInfos(
  calendars: CalendarFile[],
  events: CalendarEventDefinition[]
): TimelineEpochInfo[] {
  const calendarById = new Map(
    calendars.map((calendar) => [calendar.id, calendar] as const)
  );
  const byRef = new Map<string, TimelineEpochInfo>();

  events.forEach((event) => {
    const eventCalendar = calendarById.get(event.calendarId);
    if (!eventCalendar) {
      return;
    }

    const epoch = getEpochForDate(eventCalendar.definition, event.date);
    if (!epoch) {
      return;
    }

    const epochRef = buildTimelineEpochRef(eventCalendar.id, epoch.id);
    if (byRef.has(epochRef)) {
      return;
    }

    const epochLabel =
      epoch.shortName === epoch.name
        ? epoch.name
        : `${epoch.shortName} — ${epoch.name}`;

    byRef.set(epochRef, {
      epochRef,
      calendarId: eventCalendar.id,
      calendarName: eventCalendar.name,
      label:
        calendars.length > 1
          ? `${epochLabel} (${eventCalendar.name})`
          : epochLabel,
      color: "#3f8f8a"
    });
  });

  return [...byRef.values()].sort((left, right) =>
    left.label.localeCompare(right.label, undefined, {
      sensitivity: "base"
    })
  );
}

function buildTimelineMetaText(
  calendar: CalendarFile,
  selectedCalendars: CalendarFile[],
  totalItems: number,
  visibleItems: number,
  filters: {
    include: string[];
    exclude: string[];
	eraRefs?: string[];
	epochRefs?: string[];
    year?: number;
    monthIndices?: number[];
  }
): string {
  const parts = [
    selectedCalendars.length === 1
      ? calendar.name
      : `${calendar.name} +${selectedCalendars.length - 1} calendar${selectedCalendars.length === 2 ? "" : "s"}`,
    `${visibleItems}/${totalItems} events`
  ];

  if (filters.include.length > 0) {
    parts.push(`include: ${filters.include.length}`);
  }

  if (filters.exclude.length > 0) {
    parts.push(`exclude: ${filters.exclude.length}`);
  }
  
  if (filters.eraRefs && filters.eraRefs.length > 0) {
    parts.push(`eras: ${filters.eraRefs.length}`);
  }
  
  if (filters.epochRefs && filters.epochRefs.length > 0) {
    parts.push(`epochs: ${filters.epochRefs.length}`);
  }
  
  if (filters.year !== undefined) {
    parts.push(`year: ${formatYearLabel(calendar.definition, filters.year, "compact")}`);
  }

  if (filters.monthIndices !== undefined) {
    const monthNames = filters.monthIndices.map((monthIndex) =>
      getMonth(calendar.definition, monthIndex, filters.year ?? 0).name
    );

    parts.push(
      `months: ${monthNames.join(", ")}`
    );
  }

  return parts.join(" • ");
}

function buildTagButtonTitle(tag: TimelineTagInfo, included: boolean, excluded: boolean): string {
  const state = excluded ? "Excluded" : included ? "Included" : "Inactive";
  return `${tag.packName} • ${tag.tagName} • ${state}`;
}

function applyTagButtonState(
  button: HTMLButtonElement,
  color: string,
  included: boolean,
  excluded: boolean
): void {
  button.removeClass("is-include", "is-exclude");

  button.style.removeProperty("background-color");
  button.style.removeProperty("border-color");
  button.style.removeProperty("color");
  button.style.removeProperty("box-shadow");

  button.style.setProperty("--time-tag-color", color);

  if (excluded) {
    button.addClass("is-exclude");
    button.style.borderColor = color;
    button.style.color = color;
    button.style.boxShadow = `inset 0 0 0 2px ${color}`;
    return;
  }

  if (included) {
    button.addClass("is-include");
    button.style.backgroundColor = color;
    button.style.borderColor = color;
    button.style.color = getReadableTextColor(color);
    return;
  }

  button.style.borderColor = color;
}

function applyDateFilterButtonState(
  button: HTMLButtonElement,
  selected: boolean
): void {
  button.setCssProps({
    "--time-tag-color": "var(--interactive-accent)"
  });
  button.classList.toggle("is-include", selected);
}

function createActionButton(
  parent: HTMLElement,
  label: string,
  onClick: () => void | Promise<void>,
  primary = false
): HTMLButtonElement {
  const button = parent.createEl("button", {
    cls: "time-manager__button",
    text: label
  });

  button.type = "button";

  if (primary) {
    button.addClass("mod-cta");
  }

  button.addEventListener("click", () => {
    void onClick();
  });

  return button;
}

function resolveImageSrc(
  plugin: TtrpgToolsTimePlugin,
  event: CalendarEventDefinition
): string | undefined {
  if (!event.imageRef) {
    return undefined;
  }

  const file = plugin.resolveStoredFileRef(event.imageRef);
  return file ? plugin.app.vault.getResourcePath(file) : undefined;
}

function resolveNotePath(
  plugin: TtrpgToolsTimePlugin,
  event: CalendarEventDefinition
): string | undefined {
  if (!event.noteRef) {
    return undefined;
  }

  return plugin.resolveStoredFileRef(event.noteRef)?.path;
}

function normalizeSummary(summary: string | undefined): string | undefined {
  if (!summary) {
    return undefined;
  }

  const cleaned = summary.replace(/\s+/g, " ").trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function formatRangeLabel(
  calendar: CalendarFile,
  start: FantasyDate,
  end?: FantasyDate,
  timelineStyle?: ResolvedTimelineStyle
): string {
  const single = (date: FantasyDate) =>
    `${date.day}. ${getTimelineMonthName(calendar, date, timelineStyle)} ${formatYearLabel(calendar.definition, date.year, "verbose")}${formatEraSuffix(calendar, date)}`;

  if (!end || sameDate(start, end)) {
    return single(start);
  }

  if (start.year === end.year && start.monthIndex === end.monthIndex) {
	return `${start.day}–${end.day}. ${getTimelineMonthName(calendar, start, timelineStyle)} ${formatYearLabel(calendar.definition, start.year, "verbose")}${formatEraSuffix(calendar, start)}`;
  }

  return `${single(start)} → ${single(end)}`;
}

function formatEraSuffix(calendar: CalendarFile, date: FantasyDate): string {
  const era = getEraShortLabel(calendar.definition, date);
  return era ? ` ${era}` : "";
}

function sameDate(left: FantasyDate, right: FantasyDate): boolean {
  return (
    left.year === right.year &&
    left.monthIndex === right.monthIndex &&
    left.day === right.day
  );
}

function resolveTimelineStyle(calendar: CalendarFile): ResolvedTimelineStyle {
  const source: CalendarTimelineStyle | undefined = calendar.timeline;
  const cardWidth = resolvePositiveInteger(source?.cardWidth, TL_CARD_WIDTH);
  const cardHeight = resolvePositiveInteger(source?.cardHeight, TL_CARD_HEIGHT);
  const gridTileHeight = resolvePositiveInteger(
    source?.gridTileHeight,
    cardHeight
  );
  const gridTileWidth = Math.max(
    1,
    Math.round((cardWidth / cardHeight) * gridTileHeight)
  );

  return {
    name: source?.name?.trim() || "Timeline",
    align: source?.align === "right" ? "right" : "left",
	horizontalLaneLayout: source?.horizontalLaneLayout === true,
    showMoons: source?.showMoons === true,
	hoverPreviewImageOnly: source?.hoverPreviewImageOnly === true,
    moonSize: resolvePositiveInteger(source?.moonSize, TL_MOON_SIZE),
    maxSummaryLines: resolvePositiveInteger(
      source?.maxSummaryLines,
      TL_MAX_SUMMARY_LINES
    ),
    cardWidth,
    cardHeight,
    boxHeight: resolvePositiveInteger(source?.boxHeight, TL_BOX_HEIGHT),
    gridRows:
      source?.gridRows === 3 || source?.gridRows === 4
        ? source.gridRows
        : TL_GRID_ROWS,
	gridColumns: source?.gridColumns === 3 || source?.gridColumns === 4 ? source.gridColumns : 2,
    gridTileHeight,
    gridTileWidth,
	sideGapLeft: resolveNonNegativeInteger(source?.sideGapLeft, TL_SIDE_GAP_LEFT),
    sideGapRight: resolveNonNegativeInteger(source?.sideGapRight, TL_SIDE_GAP_RIGHT),
    colors: {
      bg: normalizeOptionalCssValue(source?.colors?.bg),
      accent: normalizeOptionalCssValue(source?.colors?.accent),
      hover: normalizeOptionalCssValue(source?.colors?.hover),
      title: normalizeOptionalCssValue(source?.colors?.title),
      date: normalizeOptionalCssValue(source?.colors?.date)
    },
    monthNames:
      source?.monthNames
        ?.map((entry) => entry.trim())
        .filter((entry) => entry.length > 0) ?? undefined
  };
}

function resolveTimelineItemStyle(
  item: TimelineRenderItem,
  fallback: ResolvedTimelineStyle
): ResolvedTimelineStyle {
  const source = item.calendar.timeline;
  const cardWidth = resolvePositiveInteger(source?.cardWidth, fallback.cardWidth);
  const cardHeight = resolvePositiveInteger(source?.cardHeight, fallback.cardHeight);
  const gridTileHeight = resolvePositiveInteger(
    source?.gridTileHeight,
    fallback.gridTileHeight
  );

  return {
    ...fallback,
    align: source?.align === "right" ? "right" : source?.align === "left"
      ? "left"
      : fallback.align,
    hoverPreviewImageOnly:
      typeof source?.hoverPreviewImageOnly === "boolean"
        ? source.hoverPreviewImageOnly
        : fallback.hoverPreviewImageOnly,
    maxSummaryLines: resolvePositiveInteger(
      source?.maxSummaryLines,
      fallback.maxSummaryLines
    ),
    cardWidth,
    cardHeight,
    boxHeight: resolvePositiveInteger(source?.boxHeight, fallback.boxHeight),
    gridColumns:
      source?.gridColumns === 3 || source?.gridColumns === 4
        ? source.gridColumns
        : fallback.gridColumns,
	gridTileHeight,
    gridTileWidth: Math.max(
      1,
      Math.round((cardWidth / cardHeight) * gridTileHeight)
    ),
    sideGapLeft: resolveNonNegativeInteger(
      source?.sideGapLeft,
      fallback.sideGapLeft
    ),
    sideGapRight: resolveNonNegativeInteger(
      source?.sideGapRight,
      fallback.sideGapRight
    ),
    colors: {
      bg: normalizeOptionalCssValue(source?.colors?.bg) ?? fallback.colors.bg,
      accent:
        normalizeOptionalCssValue(source?.colors?.accent) ??
        fallback.colors.accent,
      hover:
        normalizeOptionalCssValue(source?.colors?.hover) ??
        fallback.colors.hover,
      title:
        normalizeOptionalCssValue(source?.colors?.title) ??
        fallback.colors.title,
      date:
        normalizeOptionalCssValue(source?.colors?.date) ??
        fallback.colors.date
    }
  };
}

function compareTimelineRenderItems(
  left: TimelineRenderItem,
  right: TimelineRenderItem
): number {
  const startComparison = compareTimelineDates(left.start, right.start);

  if (startComparison !== 0) {
    return startComparison;
  }

  const endComparison = compareTimelineDates(
    left.end ?? left.start,
    right.end ?? right.start
  );

  if (endComparison !== 0) {
    return endComparison;
  }

  const calendarComparison = left.calendar.name.localeCompare(
    right.calendar.name,
    undefined,
    { sensitivity: "base" }
  );

  if (calendarComparison !== 0) {
    return calendarComparison;
  }

  return left.title.localeCompare(right.title, undefined, {
    sensitivity: "base"
  });
}

function compareTimelineDates(left: FantasyDate, right: FantasyDate): number {
  if (left.year !== right.year) {
    return left.year - right.year;
  }

  if (left.monthIndex !== right.monthIndex) {
    return left.monthIndex - right.monthIndex;
  }

  return left.day - right.day;
}

function getTimelineMonthName(
  calendar: CalendarFile,
  date: FantasyDate,
  timelineStyle?: ResolvedTimelineStyle
): string {
  const monthNames = timelineStyle?.monthNames ?? [];

  if (monthNames.length > 0) {
    return monthNames[mod(date.monthIndex, monthNames.length)] ?? String(date.monthIndex + 1);
  }

  return getMonth(calendar.definition, date.monthIndex, date.year).name;
}

function ymdSortKey(date: FantasyDate): number {
  return date.year * 10000 + (date.monthIndex + 1) * 100 + date.day;
}

function clearEl(el: HTMLElement): void {
  while (el.firstChild) {
    el.removeChild(el.firstChild);
  }
}

function getDocumentFor(el: HTMLElement): Document {
  return (el as HTMLElement & { doc?: Document }).doc ?? el.ownerDocument;
}

function normalizeColor(value?: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value ?? "") ? (value as string) : "#d46b65";
}

function normalizeOptionalCssValue(value: string | undefined): string | undefined {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

function resolvePositiveInteger(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && Math.trunc(value) > 0
    ? Math.trunc(value)
    : fallback;
}

function resolveNonNegativeInteger(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && Math.trunc(value) >= 0
    ? Math.trunc(value)
    : fallback;
}

function mod(value: number, length: number): number {
  return ((value % length) + length) % length;
}

function resolveTimelineFilterPaneSettings(
  calendar: CalendarFile
): {
  showYears: boolean;
  showMonths: boolean;
  showEras: boolean;
  showEpochs: boolean;
  yearSelectorMode: TimelineFilterDateSelectorMode;
  monthSelectorMode: TimelineFilterDateSelectorMode;
  contentOrder: "dates-first" | "tags-first";
} {
  return {
    showYears: calendar.timelineFilter?.showYears !== false,
    showMonths:
      calendar.timelineFilter?.showYears !== false &&
      calendar.timelineFilter?.showMonths !== false,
    showEras: calendar.timelineFilter?.showEras !== false,
	showEpochs: calendar.timelineFilter?.showEpochs !== false,
    yearSelectorMode:
      calendar.timelineFilter?.yearSelectorMode === "dropdown"
        ? "dropdown"
        : "buttons",
    monthSelectorMode:
      calendar.timelineFilter?.monthSelectorMode === "dropdown"
        ? "dropdown"
        : "buttons",
    contentOrder:
      calendar.timelineFilter?.contentOrder === "tags-first"
        ? "tags-first"
        : "dates-first"
  };
}

function buildTimelineEraRef(calendarId: string, eraId: string): string {
  return `${calendarId}:${eraId}`;
}

function buildTimelineEpochRef(calendarId: string, epochId: string): string {
  return `${calendarId}:${epochId}`;
}

const TIMELINE_CALENDAR_COLORS = ["#d46b65", "#3f8f8a", "#7d6cc4", "#d28a3f"];

function captureTimelineFilterScroll(
  content: HTMLElement
): TimelineFilterScrollSnapshot {
  const contentRect = content.getBoundingClientRect();
  const anchors = Array.from(
    content.querySelectorAll<HTMLElement>("[data-time-filter-anchor]")
  );
  const visibleAnchor =
    anchors.find((anchor) => anchor.getBoundingClientRect().bottom > contentRect.top) ??
    anchors[0];

  return {
    top: content.scrollTop,
    anchor: visibleAnchor
      ? {
          key: visibleAnchor.dataset.timeFilterAnchor ?? "",
          offset: visibleAnchor.getBoundingClientRect().top - contentRect.top
        }
      : undefined
  };
}

function getReadableTextColor(hexColor: string): string {
  const normalized = hexColor.replace("#", "");

  if (normalized.length !== 6) {
    return "#ffffff";
  }

  const red = Number.parseInt(normalized.slice(0, 2), 16);
  const green = Number.parseInt(normalized.slice(2, 4), 16);
  const blue = Number.parseInt(normalized.slice(4, 6), 16);
  const brightness = (red * 299 + green * 587 + blue * 114) / 1000;

  return brightness >= 160 ? "#1f1f1f" : "#ffffff";
}