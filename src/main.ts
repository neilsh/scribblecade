import { HAND_MADE_LEVEL } from "./levels/hand-made";
import { playLevel, showOops } from "./shell/playScreen";
import { mountSnapScreen } from "./shell/snapScreen";

const root = document.querySelector<HTMLElement>("#app");
if (root && (location.hash === "#play" || location.hash === "#play-dynamic")) {
  // The hand-made level, for trying the platformer without a photo.
  // Spike (issue #9): #play-dynamic plays it with the dynamic hero.
  const hero = location.hash === "#play-dynamic" ? "dynamic" : "kinematic";
  playLevel(root, HAND_MADE_LEVEL, undefined, { hero }).catch((error: unknown) => {
    showOops(root, error);
  });
} else if (root) {
  mountSnapScreen(root);
}
