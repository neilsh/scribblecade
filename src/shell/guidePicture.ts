import { INK_COLORS } from "../scene/palette";
import { GUIDE_BOX, type Guide } from "./guides";

// oxlint-disable-next-line import/no-unassigned-import -- the picture styles load as a side effect
import "./guideScreen.css";

const SVG = "http://www.w3.org/2000/svg";

/** A key color as CSS. */
export function css(color: number): string {
  return `#${color.toString(16).padStart(6, "0")}`;
}

/** A guide's sample drawing, in marker strokes on white paper. */
export function guidePicture(guide: Guide): SVGSVGElement {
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
