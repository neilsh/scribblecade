import { JUMP_RULES, type Rules } from "../platformer/rules";
import { propsOf, type EntityProps } from "../level/edits";
import { stickerCells, type Sticker } from "../level/stickers";
import { cropImage, type RgbaImage } from "../vision/image";
import { cutInk, type Look } from "../scene/look";
import { clearPictureUrl, pictureUrl } from "./pictures";

/** A shelf picture's long side, in pixels. */
const PICTURE_SIDE = 128;

/**
 * `sticker` with what it carries beyond its cells: "stay put until touched"
 * when it is purple and set so (or the level's rule says so), and its picture cropped from `page`, the
 * flattened page of a map `mapWidth` cells wide (none for a level with no
 * photo: the shelf then draws its cells), and its real ink cut from
 * `look`, the level's look as played (see `photoLook`).
 */
export function dressSticker(
  sticker: Sticker,
  mapWidth: number,
  page: RgbaImage | undefined,
  entityEdits: ReadonlyMap<number, EntityProps>,
  rules: Rules = JUMP_RULES,
  look?: Look,
): Sticker {
  const staysPut =
    sticker.color === "purple" &&
    (propsOf(entityEdits, stickerCells(sticker, mapWidth)).staysPut ?? rules.purple === "staysPut");
  const { box } = sticker;
  let picture: string | undefined;
  if (page)
    try {
      const scale = page.width / mapWidth;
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
  let ink: string | undefined;
  if (look)
    try {
      const cut = cutInk(look, box, new Set(stickerCells(sticker, mapWidth)));
      ink = cut && clearPictureUrl(cut);
    } catch (error) {
      // Stamps are then drawn flat in the key color.
      console.error("Couldn't cut the sticker's ink:", error);
    }
  return {
    ...sticker,
    ...(ink ? { ink } : {}),
    ...(staysPut ? { staysPut } : {}),
    ...(picture ? { picture } : {}),
  };
}
