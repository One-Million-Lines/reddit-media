/**
 * Gallery header/toolbar. Emits high-level intents; it holds no feed state.
 */
import type {
  Density,
  GallerySettings,
  MediaFilter,
  SortMode,
} from "../settings/settings-schema.js";
import { COLUMN_WIDTH_BOUNDS } from "../settings/settings-schema.js";
import { el, svgIcon, setText } from "../shared/dom.js";
import { t } from "../shared/i18n.js";
import { ICON } from "./icons.js";

export interface ToolbarCallbacks {
  onFilter: (filter: MediaFilter) => void;
  onSort: (sort: SortMode) => void;
  onDensity: (density: Density) => void;
  onColumnWidth: (width: number) => void;
  onToggleTheme: () => void;
  onAbout: () => void;
  onClose: () => void;
}

export class GalleryToolbar {
  readonly element: HTMLElement;
  private titleEl: HTMLElement;
  private countEl: HTMLElement;
  private statusEl: HTMLElement;
  private sortSelect: HTMLSelectElement;

  constructor(settings: GallerySettings, private readonly cb: ToolbarCallbacks) {
    this.element = el("header", { className: "rmg-header", role: "banner" });

    const brand = el("div", { className: "rmg-brand" });
    brand.appendChild(el("span", { className: "rmg-brand-dot" }));
    brand.appendChild(el("span", { text: t("toolbarBrand") }));

    this.titleEl = el("span", { className: "rmg-title" });
    this.countEl = el("span", { className: "rmg-count" });
    this.statusEl = el("span", { className: "rmg-count", role: "status" });
    this.statusEl.setAttribute("aria-live", "polite");

    const controls = el("div", { className: "rmg-controls" });

    // Filter segmented control.
    const filterSeg = this.buildSegment<MediaFilter>(
      t("mediaFilterAria"),
      [
        { value: "both", label: t("filterAll") },
        { value: "images", label: t("filterImages") },
        { value: "videos", label: t("filterVideos") },
      ],
      settings.mediaFilter,
      (v) => this.cb.onFilter(v),
    );

    // Sort select.
    this.sortSelect = el("select", { className: "rmg-select", ariaLabel: t("sortOrderAria") }) as HTMLSelectElement;
    for (const [value, label] of [
      ["source", t("sortSource")],
      ["score", t("sortScore")],
      ["comments", t("sortComments")],
    ] as [SortMode, string][]) {
      const opt = el("option", { text: label }) as HTMLOptionElement;
      opt.value = value;
      this.sortSelect.appendChild(opt);
    }
    this.sortSelect.value = settings.sortMode;
    this.sortSelect.addEventListener("change", () =>
      this.cb.onSort(this.sortSelect.value as SortMode),
    );

    // Density segmented control.
    const densitySeg = this.buildSegment<Density>(
      t("densityAria"),
      [
        { value: "comfortable", label: t("densityComfort") },
        { value: "compact", label: t("densityCompact") },
      ],
      settings.density,
      (v) => this.cb.onDensity(v),
    );

    // Column width slider.
    const range = el("input", { className: "rmg-range", type: "range", ariaLabel: t("columnWidthAria") }) as HTMLInputElement;
    range.min = String(COLUMN_WIDTH_BOUNDS.min);
    range.max = String(COLUMN_WIDTH_BOUNDS.max);
    range.step = "20";
    range.value = String(settings.targetColumnWidth);
    range.addEventListener("input", () => this.cb.onColumnWidth(Number(range.value)));

    // About + theme + close.
    const aboutBtn = this.iconButton(ICON.info, t("aboutButtonAria"), () => this.cb.onAbout());
    const themeBtn = this.iconButton(ICON.settings, t("toggleThemeAria"), () => this.cb.onToggleTheme());
    const closeBtn = this.iconButton(ICON.close, t("closeGalleryAria"), () => this.cb.onClose());
    closeBtn.classList.add("rmg-close");

    controls.append(filterSeg, this.sortSelect, densitySeg, range, this.statusEl, aboutBtn, themeBtn, closeBtn);

    // Feed label badge comes first in the top-left, then brand, then count.
    this.element.append(this.titleEl, brand, this.countEl, el("span", { className: "rmg-spacer" }), controls);
  }

  private buildSegment<T extends string>(
    label: string,
    options: { value: T; label: string }[],
    active: T,
    onSelect: (value: T) => void,
  ): HTMLElement {
    const seg = el("div", { className: "rmg-seg", role: "group", ariaLabel: label });
    for (const opt of options) {
      const btn = el("button", { type: "button", text: opt.label });
      btn.setAttribute("aria-pressed", String(opt.value === active));
      btn.dataset.value = opt.value;
      btn.addEventListener("click", () => {
        for (const child of seg.children) child.setAttribute("aria-pressed", "false");
        btn.setAttribute("aria-pressed", "true");
        onSelect(opt.value);
      });
      seg.appendChild(btn);
    }
    return seg;
  }

  private iconButton(path: readonly string[], label: string, onClick: () => void): HTMLButtonElement {
    const btn = el("button", { className: "rmg-iconbtn", type: "button", ariaLabel: label }) as HTMLButtonElement;
    btn.appendChild(svgIcon([...path], 18));
    btn.addEventListener("click", onClick);
    return btn;
  }

  setTitle(title: string): void {
    setText(this.titleEl, title);
  }

  setCount(shown: number, total: number): void {
    setText(
      this.countEl,
      shown === total
        ? t("countMedia", String(total))
        : t("countShownCollected", [String(shown), String(total)]),
    );
  }

  setStatus(text: string): void {
    setText(this.statusEl, text);
  }
}
