/**
 * Tiny DOM helpers. All UI text goes through `setText` (textContent only) so that
 * extracted Reddit content can never be interpreted as markup. No innerHTML is
 * used anywhere in the extension.
 */

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Partial<{
    className: string;
    id: string;
    text: string;
    title: string;
    type: string;
    role: string;
    tabIndex: number;
    ariaLabel: string;
  }>,
  attrs?: Record<string, string>,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props?.className) node.className = props.className;
  if (props?.id) node.id = props.id;
  if (props?.text != null) node.textContent = props.text;
  if (props?.title) node.title = props.title;
  if (props?.type) (node as HTMLInputElement).type = props.type;
  if (props?.role) node.setAttribute("role", props.role);
  if (props?.tabIndex != null) node.tabIndex = props.tabIndex;
  if (props?.ariaLabel) node.setAttribute("aria-label", props.ariaLabel);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  }
  return node;
}

export function setText(node: Node, text: string): void {
  node.textContent = text;
}

export function clear(node: Node): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

/**
 * Create an SVG icon from a whitelisted set of path definitions. The `d`
 * attribute values are static constants defined in the UI layer — never derived
 * from page content.
 */
export function svgIcon(paths: readonly string[], size = 20): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const d of paths) {
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", d);
    p.setAttribute("fill", "currentColor");
    svg.appendChild(p);
  }
  return svg;
}
