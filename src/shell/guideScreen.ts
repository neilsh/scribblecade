import { KEY_COLORS, type KeyColor } from "../level/level-map";
import { INK_COLORS } from "../scene/palette";
import { button, el } from "./dom";
import { GUIDE_BOX, GUIDES, type Guide } from "./guides";
import { COLOR_NAMES } from "./editScreen";

// oxlint-disable-next-line import/no-unassigned-import -- the screen's styles load as a side effect
import "./guideScreen.css";

const SVG = "http://www.w3.org/2000/svg";

/** A key color as CSS. */
function css(color: number): string {
  return `#${color.toString(16).padStart(6, "0")}`;
}

/** A guide's sample drawing, in marker strokes on white paper. */
function picture(guide: Guide): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", `0 0 ${GUIDE_BOX.width} ${GUIDE_BOX.height}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `A ${guide.name} drawing`);
  svg.classList.add("guide-picture");
  for (const stroke of guide.picture) {
    const path = document.createElementNS(SVG, "path");
    const ink = css(INK_COLORS[stroke.color]);
    path.setAttribute("d", stroke.d);
    path.setAttribute("stroke", ink);
    path.setAttribute("fill", stroke.fill === true ? ink : "none");
    svg.append(path);
  }
  return svg;
}

/** A round dot of a key color's ink. */
function swatch(color: KeyColor): HTMLSpanElement {
  const dot = el("span", { className: "swatch" });
  dot.style.background = css(INK_COLORS[color]);
  return dot;
}

/**
 * The How to draw screen (docs/spec.md, How to draw): one game at a time,
 * a sample drawing and what each color does in it. Print prints the page,
 * to keep beside the paper while drawing.
 */
export function showGuideScreen(root: HTMLElement, onBack: () => void, start = 0): void {
  const show = (index: number, focus = false): void => {
    const guide = GUIDES[index] ?? GUIDES[0];
    if (!guide) return;
    const tabs = GUIDES.map((other, i) => {
      const tab = button(other.name, () => {
        show(i, true);
      });
      tab.setAttribute("aria-pressed", String(i === index));
      return tab;
    });
    const colors = KEY_COLORS.map((color) =>
      el("li", {}, [swatch(color), el("b", {}, COLOR_NAMES[color]), ` ${guide.colors[color]}`]),
    );
    root.replaceChildren(
      el("div", { className: "snap guide" }, [
        el("h1", {}, `How to draw: ${guide.name}`),
        el("div", { className: "buttons guide-tabs" }, tabs),
        el("p", { className: "hint" }, guide.goal),
        el("div", { className: "guide-body" }, [
          picture(guide),
          el("ul", { className: "guide-colors" }, colors),
        ]),
        el("div", { className: "buttons guide-actions" }, [
          button("Back", onBack),
          button("Print", () => {
            window.print();
          }),
        ]),
      ]),
    );
    if (focus) tabs[index]?.focus();
  };
  show(start);
}
