/** Detailed mode, for grown-ups: turned on in the gallery, it lasts until the app closes. */
let detailed = false;

export function isDetailed(): boolean {
  return detailed;
}

export function setDetailed(on: boolean): void {
  detailed = on;
}
