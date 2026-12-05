import { registerOffline } from "./offline/register";
import { HAND_MADE_LEVEL } from "./levels/hand-made";
import { showOops } from "./shell/oops";
import { mountSnapScreen } from "./shell/snapScreen";

const root = document.querySelector<HTMLElement>("#app");
if (root && location.hash === "#play") {
  // The hand-made level, for trying the platformer without a photo.
  import("./shell/playScreen")
    .then(async ({ playLevel }) => playLevel(root, HAND_MADE_LEVEL))
    .catch((error: unknown) => {
      showOops(root, error);
    });
} else if (root) {
  mountSnapScreen(root);
}

registerOffline();
