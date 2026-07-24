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
    brand.appendChild(el("span", { text: "Media Gallery" }));

    this.titleEl = el("span", { className: "rmg-title" });
    this.countEl = el("span", { className: "rmg-count" });
    this.statusEl = el("span", { className: "rmg-count", role: "status" });
    this.statusEl.setAttribute("aria-live", "polite");

    const controls = el("div", { className: "rmg-controls" });

    // Filter segmented control.
    const filterSeg = this.buildSegment<MediaFilter>(
      "Media filter",
      [
        { value: "both", label: "All" },
        { value: "images", label: "Images" },
        { value: "videos", label: "Videos" },
      ],
      settings.mediaFilter,
      (v) => this.cb.onFilter(v),
    );

    // Sort select.
    this.sortSelect = el("select", { className: "rmg-select", ariaLabel: "Sort order" }) as HTMLSelectElement;
    for (const [value, label] of [
      ["source", "Newest first (feed order)"],
      ["score", "Top score"],
      ["comments", "Most comments"],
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
      "Density",
      [
        { value: "comfortable", label: "Comfort" },
        { value: "compact", label: "Compact" },
      ],
      settings.density,
      (v) => this.cb.onDensity(v),
    );

    // Column width slider.
    const range = el("input", { className: "rmg-range", type: "range", ariaLabel: "Column width" }) as HTMLInputElement;
    range.min = String(COLUMN_WIDTH_BOUNDS.min);
    range.max = String(COLUMN_WIDTH_BOUNDS.max);
    range.step = "20";
    range.value = String(settings.targetColumnWidth);
    range.addEventListener("input", () => this.cb.onColumnWidth(Number(range.value)));

    // About + theme + close.
    const aboutBtn = this.iconButton(ICON.info, "About", () => this.cb.onAbout());
    const themeBtn = this.iconButton(ICON.settings, "Toggle theme", () => this.cb.onToggleTheme());
    const closeBtn = this.iconButton(ICON.close, "Close gallery", () => this.cb.onClose());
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
      shown === total ? `${total} media` : `${shown} shown · ${total} collected`,
    );
  }

  setStatus(text: string): void {
    setText(this.statusEl, text);
  }
}
