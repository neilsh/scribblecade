import { JUMP_RULES, type Rules } from "../platformer/rules";
import { propsOf, type EntityProps } from "../level/edits";
import { stickerCells, type Sticker } from "../level/stickers";
import { cropImage, type RgbaImage } from "../vision/image";
import { pictureUrl } from "./pictures";

/** A shelf picture's long side, in pixels. */
const PICTURE_SIDE = 128;

/**
 * `sticker` with what it carries beyond its cells: "stay put until touched"
 * when it is purple and set so (or the level's rule says so), and its picture cropped from `page`, the
 * flattened page of a map `mapWidth` cells wide.
 */
export function dressSticker(
  sticker: Sticker,
  mapWidth: number,
  page: RgbaImage,
  entityEdits: ReadonlyMap<number, EntityProps>,
  rules: Rules = JUMP_RULES,
): Sticker {
  const staysPut =
    sticker.color === "purple" &&
    (propsOf(entityEdits, stickerCells(sticker, mapWidth)).staysPut ?? rules.purple === "staysPut");
  const scale = page.width / mapWidth;
  const { box } = sticker;
  let picture: string | undefined;
  try {
    picture = pictureUrl(
      cropImage(
        page,
        {
          x: box.x * scale,
          y: box.y * scale,
          width: box.width * scale,
          height: box.height * scale,
        },
        PICTURE_SIDE,
      ),
    );
  } catch (error) {
    // The shelf draws the cells instead.
    console.error("Couldn't make the sticker's picture:", error);
  }
  return { ...sticker, ...(staysPut ? { staysPut } : {}), ...(picture ? { picture } : {}) };
}
