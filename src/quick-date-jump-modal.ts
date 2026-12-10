import { Modal } from "obsidian";
import { clampDate, getMonthsForYear } from "./calendar";
import type TtrpgToolsTimePlugin from "./main";

export class QuickDateJumpModal extends Modal {
  private year: number;
  private monthIndex: number;
  private day: number;

  constructor(private readonly plugin: TtrpgToolsTimePlugin) {
    super(plugin.app);

    const date = plugin.activeCalendar?.state.cursorDate ?? {
      year: 1,
      monthIndex: 0,
      day: 1
    };

    this.year = date.year;
    this.monthIndex = date.monthIndex;
    this.day = date.day;
  }

  onOpen(): void {
    this.modalEl.addClass("time-flex-modal");
    this.contentEl.addClass(
      "time-flex-modal__content",
      "time-modal",
      "time-quick-date-jump"
    );

    this.render();
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private render(): void {
    const calendar = this.plugin.activeCalendar;

    if (!calendar) {
      this.close();
      return;
    }

    const normalized = clampDate(
      {
        year: this.year,
        monthIndex: this.monthIndex,
        day: this.day
      },
      calendar.definition
    );

    this.year = normalized.year;
    this.monthIndex = normalized.monthIndex;
    this.day = normalized.day;

    const months = getMonthsForYear(calendar.definition, this.year);
    const selectedMonth = months[this.monthIndex];

    this.contentEl.empty();

    this.contentEl.createEl("h2", {
      text: "Jump to date"
    });

    this.contentEl.createEl("p", {
      cls: "setting-item-description",
      text: `Choose a date in ${calendar.name}.`
    });

    const fields = this.contentEl.createDiv({
      cls: "time-inline-fields time-inline-fields--triple"
    });

    const yearField = fields.createDiv({ cls: "time-inline-field" });
    yearField.createEl("label", {
      cls: "time-inline-field__label",
      text: "Year"
    });

    const yearInput = yearField.createEl("input", {
      cls: "time-inline-field__input"
    });
    yearInput.type = "number";
    yearInput.value = String(this.year);
    yearInput.addEventListener("input", () => {
      this.year = Math.trunc(Number(yearInput.value) || 0);
    });
    yearInput.addEventListener("change", () => this.render());
    yearInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void this.submit();
      }
    });

    const monthField = fields.createDiv({ cls: "time-inline-field" });
    monthField.createEl("label", {
      cls: "time-inline-field__label",
      text: "Month"
    });

    const monthSelect = monthField.createEl("select", {
      cls: "time-inline-field__input"
    });

    months.forEach((month, index) => {
      const option = monthSelect.createEl("option", {
        text: month.name
      });
      option.value = String(index);
    });

    monthSelect.value = String(this.monthIndex);
    monthSelect.addEventListener("change", () => {
      this.monthIndex = Math.max(0, Math.trunc(Number(monthSelect.value) || 0));
      this.render();
    });

    const dayField = fields.createDiv({ cls: "time-inline-field" });
    dayField.createEl("label", {
      cls: "time-inline-field__label",
      text: "Day"
    });

    const dayInput = dayField.createEl("input", {
      cls: "time-inline-field__input"
    });
    dayInput.type = "number";
    dayInput.min = "1";
    dayInput.max = String(selectedMonth?.days ?? 1);
    dayInput.value = String(this.day);
    dayInput.addEventListener("input", () => {
      this.day = Math.max(1, Math.trunc(Number(dayInput.value) || 1));
    });
    dayInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void this.submit();
      }
    });

    const footer = this.contentEl.createDiv({
      cls: "time-modal__footer"
    });

    const jumpButton = footer.createEl("button", {
      cls: "time-manager__button mod-cta",
      text: "Jump"
    });
    jumpButton.type = "button";
    jumpButton.addEventListener("mousedown", (event) => {
      event.preventDefault();
    });
    jumpButton.addEventListener("click", () => {
      void this.submit();
    });

    const cancelButton = footer.createEl("button", {
      cls: "time-manager__button",
      text: "Cancel"
    });
    cancelButton.type = "button";
    cancelButton.addEventListener("click", () => this.close());
  }

  private async submit(): Promise<void> {
    const calendar = this.plugin.activeCalendar;

    if (!calendar) {
      this.close();
      return;
    }

    const targetDate = clampDate(
      {
        year: this.year,
        monthIndex: this.monthIndex,
        day: this.day
      },
      calendar.definition
    );

    await this.plugin.updateActiveCalendarState({
      cursorDate: targetDate
    });

    this.close();
  }
}