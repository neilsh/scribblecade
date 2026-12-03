/** Makes an element with properties and children. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  children: string | readonly (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...(typeof children === "string" ? [children] : children));
  return node;
}

/** A big button. */
export function button(label: string, onClick: () => void): HTMLButtonElement {
  const b = el("button", { type: "button", className: "big-button" }, label);
  b.addEventListener("click", onClick);
  return b;
}
