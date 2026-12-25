import { useState, type SyntheticEvent } from "react";

import { NameText } from "@/components/library/name-text";
import { useElementSize } from "@/components/library/use-element-size";
import {
  besideFormCrop,
  fitCutout,
  fitPicture,
  fullPictureUrl,
  isCutout,
  isWidePicture,
  greyOnBlack,
  posterNameSize,
  quietShare,
  type Pixel,
  type Size,
} from "@/lib/asset-picture";
import { pictureTransitionStyle } from "@/lib/picture-transition";
import { cn } from "@/lib/utils";

export type PictureShape = "loading" | "tall" | "wide" | "none";

/** `quiet` is the part of a cut-out that words can stand on; other pictures have none. */
type LoadedPicture = Size & { quiet: number | null };

type AssetPictureProps = {
  name: string;
  url: string | null;
  sensitive: boolean;
  shape: PictureShape;
  /** The place belongs to a picture that lies across the screen. */
  editing?: boolean;
  onShapeChange: (shape: PictureShape) => void;
};

/** Pictures from other servers cannot be read; they count as ordinary rectangular ones. */
function readQuietShare(image: HTMLImageElement) {
  const side = 96;
  const canvas = document.createElement("canvas");
  canvas.width = side;
  canvas.height = side;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    return null;
  }

  try {
    context.drawImage(image, 0, 0, side, side);
    const { data } = context.getImageData(0, 0, side, side);
    const pixels = Array.from({ length: side * side }, (_, index): Pixel => {
      const [red, green, blue, alpha] = data.subarray(index * 4, index * 4 + 4);
      return [red, green, blue, alpha];
    });
    return isCutout([pixels[0], pixels[side - 1]])
      ? quietShare(pixels.map(greyOnBlack), side)
      : null;
  } catch {
    return null;
  }
}

function PosterName({ name }: { name: string }) {
  const [ref, size] = useElementSize<HTMLDivElement>();

  return (
    <div ref={ref} className="absolute inset-0 flex items-center overflow-hidden">
      {size.width > 0 && (
        <h1
          className="font-semibold tracking-[-0.035em] [overflow-wrap:anywhere]"
          style={{ fontSize: posterNameSize(name, size), lineHeight: 1.06 }}
        >
          <NameText name={name} />
        </h1>
      )}
    </div>
  );
}

/** The product picture as large as the window allows; without one the name takes its place. */
export function AssetPicture({
  name,
  url,
  sensitive,
  shape,
  editing = false,
  onShapeChange,
}: AssetPictureProps) {
  const [ref, place] = useElementSize<HTMLDivElement>();
  const [picture, setPicture] = useState<LoadedPicture | null>(null);
  const fullUrl = url ? fullPictureUrl(url) : null;
  const [source, setSource] = useState(fullUrl);
  /** The mouse has moved here since this picture came; one that only rests uncovers nothing. */
  const [pointed, setPointed] = useState(false);

  const handleLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const image = event.currentTarget;
    const isVector = image.currentSrc.startsWith("data:image/svg+xml");
    const size = {
      // A drawing has no pixels of its own to run out of.
      width: image.naturalWidth * (isVector ? 8 : 1),
      height: image.naturalHeight * (isVector ? 8 : 1),
    };
    setPicture({ ...size, quiet: readQuietShare(image) });
    onShapeChange(isWidePicture(size) ? "wide" : "tall");
  };
  const handleError = () => {
    if (source !== url) {
      setSource(url);
    } else {
      onShapeChange("none");
    }
  };

  if (!source || shape === "none") {
    return <PosterName name={name} />;
  }

  const quiet = editing ? null : (picture?.quiet ?? null);
  const frame = picture
    ? quiet !== null
      ? fitCutout(picture, place, quiet)
      : fitPicture(picture, place, editing ? besideFormCrop : undefined)
    : null;

  return (
    <div
      ref={ref}
      className={cn(
        "absolute inset-0",
        quiet === null && "overflow-hidden",
      )}
      data-stage-frame=""
      data-sensitive-preview={sensitive ? (pointed ? "" : "covered") : undefined}
      style={pictureTransitionStyle}
      onPointerMove={(event) => {
        if (event.movementX || event.movementY) setPointed(true);
      }}
    >
      <img
        data-stage-picture=""
        src={source}
        alt={name}
        draggable={false}
        className={cn("absolute max-w-none", sensitive && "sensitive-thumbnail-media")}
        style={{
          ...(frame ?? { width: 0, height: 0 }),
          visibility: frame ? undefined : "hidden",
        }}
        onLoad={handleLoad}
        onError={handleError}
      />
    </div>
  );
}
