import { mountSnapScreen } from "./shell/snapScreen";

const root = document.querySelector<HTMLDivElement>("#app");
if (root) {
  mountSnapScreen(root);
}
