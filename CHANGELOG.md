Changelog

# 1.1.0
- Added configurable Timeline tag matching for included tags.
- Timeline filters can now match **any selected tag** (OR, default) or **all selected tags** (AND).
- Tag exclusions still take priority in both matching modes.
- Added `tagMatch: all` support for embedded timeline code blocks.
- Added a tag-matching selector to the Timeline Insert dialog and Timeline Filter pane.
- Timeline Filter pane now always displays the **Any tag**, **All tags**, and **Clear filters** controls instead of showing them only after a filter was selected.
- Added independent calendar **Epochs** with start/end dates and optional descriptions.
- Epochs can continue across Era boundaries and are not constrained by Era ranges.
- Added Epoch management to the Calendar Editor.
- Added Epoch filtering to the standalone Timeline Filter pane.
- Added a calendar-specific option to show or hide Epoch filters.
- The active Epoch is now shown below the year in the Calendar Rail when one applies to the selected date.
- Era and Epoch descriptions now share the existing description toggle and are rendered as separate collapsible sections.
- Added short labels for Epochs, matching the existing Era short-label workflow.
- Added Epoch column headings in the Epoch editor for clearer field identification.
- Calendar Rail now uses the active Epoch short label instead of the full Epoch name.
- Active Epochs are now shown below the month title in week/month views and below the year title in year view.
- Added an optional automatic **horizontal Timeline lane layout**.
- Horizontal Timeline cards can now move into additional lanes when event date ranges overlap.
- Later-starting overlapping events are placed in lower lanes.
- Lower-lane cards visually extend across the duration of overlapping cards in higher lanes, making shared time ranges easier to recognize.
- The lane layout keeps chronological gaps visible and supports three or more lanes when required.
- The lane behavior is configured per calendar in **Timeline style** and does not modify stored event dates.
- Added a **Jump to date** modal for quickly selecting a calendar year, month, and day from the Controls pane and public Controls API.
- Refined horizontal Timeline lane layout behavior.
- Cards in the first (top) lane now always retain the original fixed card width and sequential layout.
- Only cards in lower lanes expand across columns when their actual date range overlaps cards in higher lanes.
- Lane assignment now uses real event ranges only, preventing visual card expansion from creating unnecessary extra lanes.
- Added a calendar-level **Enable year 0** option.
- Calendars can now use either astronomical year numbering (`… -1, 0, 1 …`) or historical year numbering without year `0` (`… -2, -1, 1, 2 …`).
- Calendar-core date navigation now skips year `0` when it is disabled.
- Absolute-day conversion, weekday progression, leap cycles, intercalary-day cycles, weather-cycle reset calculations, and era-relative years now remain continuous when crossing the `-1 → 1` boundary.
- Calendar dates containing year `0` are normalized to year `1` when year `0` is disabled.
- Fixed recurrence expansion and event-index rebuilding for calendars without year `0`.
- Multi-year events and recurring-event horizons now traverse the historical `-1 → 1` boundary without producing an invalid year `0`.
- Pattern recurrences now correctly use year `-1` as the predecessor of year `1` when year `0` is disabled.
- Fixed persistence of the calendar-level **Enable year 0** setting.
- Fixed fallback Era creation for calendars without year `0`; default Eras now start in year `1`.
- Normalized calendar markers when loading calendars without year `0`.
- Fixed a TypeScript error in legacy event-copy cleanup caused by passing a calendar id string where a calendar definition was required.

# 1.0.0
- Documented that year `0` and negative years are supported across calendar navigation, events, Frontmatter imports, weather, moons, and recurrence calculations.
- Added a Style Settings slider for light-theme Timeline box brightness.
- The brightness adjustment affects only Timeline Style entries with a custom box background and does not affect dark Obsidian themes.
- Added optional Style Settings color pickers for normal calendar day cells, the calendar header, and the calendar content/scroller area.
- Added a themed Style Settings color for month names in Calendar View.
- Added a calendar-specific fixed weekday-label abbreviation setting for Calendar View.
- Weekday labels can now use full names or a fixed length of 1, 2, 3, or 4 characters.
- Removed width-based automatic weekday abbreviation, so weekday labels no longer depend on window resizing, view refreshes, or changing the displayed year.

# 0.9.7
- Refined the layout for multi‑day timeline cards, using the same portrait media dimensions as single‑day tiles while keeping the card body visually connected beneath the rounded image edges.
- Added an option to show hover previews only when hovering over event images.
- Added a vertical Timeline Grid layout.
- Vertical Grid fills events from left to right and continues on the next row.
- Multi-day events expand downward and automatically grow further when overlapping events in other columns require a visible shared time span.
- Added separate horizontal-grid row and vertical-grid column settings, plus clearer layout choices in the Timeline Insert dialog.
- Added year and month filtering to the standalone Timeline Filter pane.
- Timeline date filters only list years and months that contain events.
- Added calendar-specific Timeline Filter pane settings.
- Calendar editors can now choose whether timeline year/month filters use buttons or dropdowns.
- When only one event year exists, the Timeline Filter pane shows its month filters directly.
- Clear filters now resets timeline tag, year, and month filters.
- Preserved the Timeline Filter pane scroll position when filters are changed, preventing the pane from jumping back to the top after each selection.
- Added right-click exclusive month selection for month filter buttons.
- Added a calendar-specific option to show tag filters before date filters or date filters before tag filters.

# 0.9.6
- Added progressive season-color transitions between adjacent seasons in calendar and day views.
- Added optional calendar-specific Frontmatter import filtering.
- Added configurable Frontmatter calendar-filter property names and per-calendar accepted filter values.
- Frontmatter calendar filters support scalar values, comma-separated values, and YAML lists.
- Added a scrollbar for timeline events that do not have a linked note.

# 0.9.5
- Improved the **Edit weather pack** workflow with a more compact, structured editor layout.
- Added a live weather preview for monthly weather-pack baselines.
- The preview updates while changing weather-pack values and shows daily weather icons, high temperatures, and detailed hover information.
- Improved temperature input handling in the weather-pack editor for the configured Celsius/Fahrenheit display unit.

# 0.9.0
- Added **Community downloads** for public fantasy calendars and weather packs.
- Added a Community Library modal with separate Calendar and Weather Pack tabs.
- Added search for community entries by name, author, description, license, or tag.
- Added filters for language and month count.
- Community calendar imports can download and store referenced assets such as banner images, moon-phase images, and named-day images.
- Imported community content uses collision-safe ids and never overwrites existing local calendars or weather packs.

# 0.8.0
- Expanded horizontal Timeline Grid mode with configurable 2, 3, or 4 grid rows.
- Added configurable Grid tile sizing through per-calendar Timeline Style settings.
- Removed the Calendar View cap for event dots: all events for a day are now rendered instead of limiting the display to three markers.
- Extended Frontmatter date imports:
  - `fc-date` can now be a YAML list of concrete dates.
  - Each list entry creates an independent event while retaining the same linked Markdown note.
  - Date lists intentionally cannot be combined with a shared end date or interval recurrence fields.
- Improved Frontmatter date parsing for fantasy calendars with intercalary and standalone days:
  - regular month names, for example `1456-Eleint-30`
  - month ids, for example `1456-eleint-30`
  - unambiguous month-name or month-id prefixes with at least three characters, for example `1456-HIG-01`
  - standalone-day ordinals via `SD`, for example `1456-SD-04`
  - non-annual standalone leap-day ordinals via `SL`, for example `1456-SL-01`
- Added bidirectional calendar linking.
- Added linked-calendar navigation to the Calendar rail/banner, the Controls pane, and the public TTRPG Tools - Controls API.
- Added linked-calendar selection to the Timeline Filter pane, allowing linked calendars to be included in the standalone timeline.
- Per‑calendar timeline styles when displaying multiple calendars.

# 0.7.0
- Added and documented Timeline Grid mode for standalone and embedded horizontal timelines.
- Grid mode renders one-day events as compact portrait tiles and multi-day events as spanning range cards.

# 0.6.8
- Added a horizontal Timeline Grid mode for standalone and embedded timelines.
- One-day events render as portrait tiles with a compact gradient date header.
- Multi-day events render as connected range cards and expand across overlapping event columns.
- Grid placement uses two preferred rows and only creates additional rows for actual overlaps.

# 0.6.7
- Fixed TypeScript type-check errors.
- Fixed weekday progression after skipped intercalary days. Calendar precomputation now respects intercalary skip rules, preventing an incorrect extra weekday shift at cycle boundaries such as Gregorian year 400 → 401.
- Fixed open-ended eras being converted into concrete end dates after saving the calendar editor. Era normalization now ignores undefined optional end fields.
- New Style Settings for the day view.

# 0.6.4
- Improved Controls API stability and added extended navigation hooks for external plugins. Refined event‑creation callbacks and unified timeline‑filter triggers for more predictable cross‑plugin behavior.

# 0.6.3
- Added a versioned public Controls API exposing navigation, event, timeline, weather, Frontmatter, management, era‑description, and fantasy‑time actions without relying on internal views or modals.

# 0.6.2
- Fixed Calendar View week navigation at month boundaries by switching to row‑based movement instead of fixed week offsets.

# 0.6.1
- Fixed Calendar View week header always showing Week 1 by using the cursor date. Added named calendar‑year week support in Week View.

# 0.6.0
- Fixed last Era not staying open, corrected CJK font orientation in rail/banner, added relative Era‑YearNumber and EraYear‑Token, added Era description toggle, fixed event‑point wrapping and style settings, added weather on/off setting, added named weeks and WeekName‑Token.

# 0.5.12
- Fixed a calendar‑rail crash caused by an undefined currentMonth variable. The rail now resolves the cursor month before rendering.

# 0.5.11
- Fixed event markers for inline named/intercalary weekday cells and added event dots to standalone named/leap‑day cards. Expanded Style Settings with rail year size/color, rail month‑label size, rail color modes, and a status‑bar toggle.

# 0.5.10
- Fixed standalone named‑day and leap‑day navigation in year view. Added right‑click actions for standalone cards including setting today, opening day view, and creating events.

# 0.5.9
- Fixed rendering of inline named days and weekday‑based intercalary leap days so they appear as visible calendar‑grid cells.

# 0.5.8
- Fixed regressions from named‑day and leap‑rule rework. Restored leap‑day data saving and preserved named‑day display positions, colors, icons, and vault images.

# 0.5.7
- Reworked named/intercalary day handling for Shire‑style calendars. Added inline holiday rendering, standalone card improvements, split named/leap‑day workflows, migrated legacy leap‑day blocks, and expanded holiday Style Settings.

# 0.5.6
- Added configurable named/intercalary days outside months, including weekday‑free days and cycle exclusions. Added rendering and editor support for named days and removed an unused temperature‑unit import.

# 0.5.5
- Restored framed fantasy‑time button editor and calendar/tag‑pack/weather‑pack overview sections while keeping declarative settings.

# 0.5.4
- Migrated plugin settings to Obsidian 1.13 declarative definitions with search support. Reworked fantasy‑time buttons and replaced deprecated slider tooltips.

# 0.5.3
- Added optional moon‑phase display and configurable moon size. Expanded Style Settings for titles, banner/rail colors, and added per‑month custom colors.

# 0.5.2
- Replaced native DOM creation with Obsidian createEl helpers to satisfy lint requirements.

# 0.5.1
- Added Style Settings support for calendar‑view theming and per‑calendar banner image selection.

# 0.2.7
- Reworked event‑creator UI layout.