export type Size = { width: number; height: number };
type PictureFrame = Size & { left: number; top: number };

/** Part of a picture that may fall outside its place before it is made smaller instead. */
const maxCrop = 0.3;
/** Beside a form the place is narrow, and the picture is only a reminder. */
export const besideFormCrop = 0.45;
/** From this ratio on a picture lies across the screen and the words stand under it. */
const wideRatio = 1.35;

const boothPictureHost = "booth.pximg.net";

/** BOOTH serves reduced copies under /c/<size>/; without that part the address is the full picture. */
export function fullPictureUrl(url: string) {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== boothPictureHost) {
      return url;
    }
    const pathname = parsed.pathname.replace(/^\/c\/[^/]+\//, "/");
    return pathname === parsed.pathname ? url : `${parsed.origin}${pathname}${parsed.search}`;
  } catch {
    return url;
  }
}

export const isWidePicture = ({ width, height }: Size) =>
  height > 0 && width / height >= wideRatio;

/**
 * Size and position of a picture in its place: as large as the place allows with at most
 * `crop` outside it, and never above its own pixels, so that it stays sharp.
 * It hangs from the top edge; what does not fit falls off at the bottom and at both sides.
 */
export function fitPicture(picture: Size, place: Size, crop = maxCrop): PictureFrame {
  if (picture.width <= 0 || picture.height <= 0 || place.width <= 0 || place.height <= 0) {
    return { width: 0, height: 0, left: 0, top: 0 };
  }

  const horizontal = place.width / picture.width;
  const vertical = place.height / picture.height;
  const scale = Math.min(
    Math.max(horizontal, vertical),
    Math.min(horizontal, vertical) / (1 - crop),
    1,
  );
  const width = Math.round(picture.width * scale);
  const height = Math.round(picture.height * scale);

  return {
    width,
    height,
    left: Math.round((place.width - width) / 2),
    top: height < place.height && scale === 1 ? Math.round((place.height - height) / 2) : 0,
  };
}

/** Grey of 0 to 255 up to which the second level of words stays readable on top of it. */
const darkEnough = 72;
/** Small lights, such as the edge of a fold, do not disturb the words. */
const calmPart = 0.94;

/**
 * Part of a picture, counted from its left side, that words can stand on.
 * `grey` holds its pixels row by row, already on black.
 */
export function quietShare(grey: ArrayLike<number>, columns: number) {
  const rows = columns > 0 ? Math.floor(grey.length / columns) : 0;
  if (rows === 0) return 0;

  for (let column = 0; column < columns; column += 1) {
    let dark = 0;
    for (let row = 0; row < rows; row += 1) {
      if (grey[row * columns + column] <= darkEnough) dark += 1;
    }
    if (dark < rows * calmPart) return column / columns;
  }
  return 1;
}

/**
 * A cut-out is not clipped at the side of its place: it stands on black, and its first `quiet` part
 * may reach under the words. When more would, it is made smaller and stands on the lower edge.
 */
export function fitCutout(picture: Size, place: Size, quiet: number): PictureFrame {
  const frame = fitPicture(picture, place);
  const widest = quiet < 1 ? Math.floor(place.width / (1 - quiet)) : Infinity;
  if (frame.width <= widest) {
    return { ...frame, left: Math.min(frame.left, place.width - frame.width) };
  }

  const height = Math.round((frame.height * widest) / frame.width);
  return {
    width: widest,
    height,
    left: place.width - widest,
    top: Math.max(0, place.height - height),
  };
}

export type Pixel = readonly [red: number, green: number, blue: number, alpha: number];

/** Brightness of a pixel that lies on black. */
export const greyOnBlack = ([red, green, blue, alpha]: Pixel) =>
  ((0.2126 * red + 0.7152 * green + 0.0722 * blue) * alpha) / 255;

const isEmptyPixel = ([red, green, blue, alpha]: Pixel) =>
  alpha < 10 || Math.max(red, green, blue) < 12;

/** Transparent or black in every corner: the thing itself is cut out already. */
export const isCutout = (corners: readonly Pixel[]) =>
  corners.length > 0 && corners.every(isEmptyPixel);

const isWideCharacter = (character: string) =>
  /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/.test(
    character,
  );

/** Rough width of a name in ems of the wide face. */
export function nameWidth(name: string) {
  let width = 0;
  for (const character of name) {
    if (isWideCharacter(character)) width += 1;
    else if (character === " ") width += 0.3;
    else if (/[A-Z0-9]/.test(character)) width += 0.8;
    else width += 0.66;
  }
  return width;
}

/** The parts of a name between the places where a line may end: file names also end after _ - and . */
export const nameParts = (name: string) => name.match(/[^_\-.]*[_\-.]+|[^_\-.]+/g) ?? [];

/** Width of the longest piece that has to stay on one line. Wide characters can end a line anywhere. */
function longestPiece(name: string) {
  let longest = 0;
  for (const part of nameParts(name)) {
    for (const word of part.split(" ")) {
      let piece = "";
      for (const character of word) {
        piece = isWideCharacter(character) ? "" : piece + character;
        longest = Math.max(longest, nameWidth(piece || character));
      }
    }
  }
  return longest;
}

const nameSteps = [
  { size: 92, lines: 1 },
  { size: 72, lines: 1 },
  { size: 54, lines: 2 },
  { size: 42, lines: 3 },
] as const;
const smallestName = 33;

/** The largest step at which the name keeps to its lines in the column beside the picture. */
export function nameSize(name: string, columnWidth: number) {
  const width = nameWidth(name);
  const longest = longestPiece(name);
  const step = nameSteps.find(
    ({ size, lines }) => width * size <= columnWidth * lines && longest * size <= columnWidth,
  );
  return step?.size ?? smallestName;
}

const posterLineHeight = 1.06;
const largestPosterName = 320;

/** For one to four lines: the part of the width and of the height of its place that a letter may take. */
function posterShares(name: string) {
  const width = Math.max(nameWidth(name), 1);
  const longest = Math.max(longestPiece(name), 1);
  return [1, 2, 3, 4].map((lines) => {
    // Words rarely fill a line, so a broken name gets a little less than its share.
    const share = lines === 1 ? 1 : 0.84;
    return {
      ofWidth: Math.min((lines * share) / width, 1 / longest),
      ofHeight: 1 / (lines * posterLineHeight),
    };
  });
}

/** Without a picture the name is the picture: the largest size that fills the place in up to four lines. */
export function posterNameSize(name: string, place: Size) {
  const sizes = posterShares(name).map(({ ofWidth, ofHeight }) =>
    Math.min(place.width * ofWidth, place.height * ofHeight, largestPosterName),
  );
  return Math.floor(Math.max(smallestName, ...sizes));
}

/** The same for a square of the wall, as a rule for the browser: the square is a size container. */
export function tileNameSize(name: string) {
  const sizes = posterShares(name).map(
    ({ ofWidth, ofHeight }) =>
      `min(${(ofWidth * 100).toFixed(3)}cqw, (100cqh - 14px) * ${ofHeight.toFixed(4)})`,
  );
  return `min(96px, max(${smallestName}px, ${sizes.join(", ")}))`;
}
