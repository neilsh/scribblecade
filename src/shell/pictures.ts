import type { RgbaImage } from "../vision/image";
import { loadPhoto } from "./loadPhoto";

/** JPEG quality for saved pictures: small files, no visible loss at this size. */
const QUALITY = 0.9;

/** Encodes a picture as a JPEG file, to save it. */
export async function encodePicture(image: RgbaImage): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No 2D canvas");
  ctx.putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Can't encode the picture"));
      },
      "image/jpeg",
      QUALITY,
    );
  });
}

/** Decodes a saved picture at its own size. */
export function decodePicture(file: Blob): Promise<RgbaImage> {
  return loadPhoto(file, Number.POSITIVE_INFINITY);
}

/** Encodes a small picture as a JPEG data URL, to keep in plain data. */
export function pictureUrl(image: RgbaImage): string {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d")?.putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
  return canvas.toDataURL("image/jpeg", QUALITY);
}

/** Encodes a small picture with clear parts as a PNG data URL, to keep in plain data. */
export function clearPictureUrl(image: RgbaImage): string {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d")?.putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
  return canvas.toDataURL("image/png");
}

/** Encodes a picture with clear parts as a PNG file, to save it. */
export async function encodeClearPicture(image: RgbaImage): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No 2D canvas");
  ctx.putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Can't encode the picture"));
    }, "image/png");
  });
}
