import { Fragment } from "react";

import { nameParts } from "@/lib/asset-picture";

/** A name that breaks where a reader would break it, also when it is a file name. */
export function NameText({ name }: { name: string }) {
  return nameParts(name).map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      {part}
    </Fragment>
  ));
}
