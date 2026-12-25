import assert from "node:assert/strict";
import { test } from "node:test";
import {
  fitCutout,
  fitPicture,
  fullPictureUrl,
  greyOnBlack,
  isCutout,
  isWidePicture,
  nameParts,
  nameSize,
  nameWidth,
  posterNameSize,
  tileNameSize,
  quietShare,
} from "./asset-picture.ts";

test("a reduced BOOTH address becomes the full picture", () => {
  assert.equal(
    fullPictureUrl("https://booth.pximg.net/c/620x620/shop/i/1/a_base_resized.jpg"),
    "https://booth.pximg.net/shop/i/1/a_base_resized.jpg",
  );
  assert.equal(
    fullPictureUrl("https://booth.pximg.net/c/1200x630_a3_g5_bffffff/shop/i/1/a.jpg"),
    "https://booth.pximg.net/shop/i/1/a.jpg",
  );
});

test("other addresses stay as they are", () => {
  for (const url of [
    "https://booth.pximg.net/shop/i/1/a.jpg",
    "https://example.com/c/620x620/a.jpg",
    "data:image/png;base64,AAAA",
    "not an address",
    "",
  ]) {
    assert.equal(fullPictureUrl(url), url);
  }
});

test("a square picture takes the full height and loses a little at both sides", () => {
  const frame = fitPicture({ width: 1200, height: 1200 }, { width: 750, height: 900 });
  assert.deepEqual(frame, { width: 900, height: 900, left: -75, top: 0 });
});

test("no more than the allowed part is lost", () => {
  const frame = fitPicture({ width: 1200, height: 1200 }, { width: 400, height: 900 });
  assert.equal(frame.width, Math.round(400 / 0.7));
  assert.ok(frame.height < 900);
});

test("a small picture is never enlarged and stands in the middle", () => {
  assert.deepEqual(fitPicture({ width: 300, height: 300 }, { width: 700, height: 900 }), {
    width: 300,
    height: 300,
    left: 200,
    top: 300,
  });
});

test("nothing is drawn without a size", () => {
  assert.deepEqual(fitPicture({ width: 0, height: 10 }, { width: 5, height: 5 }), {
    width: 0,
    height: 0,
    left: 0,
    top: 0,
  });
  assert.equal(fitPicture({ width: 10, height: 10 }, { width: 0, height: 5 }).width, 0);
});

test("a cut-out keeps its right side and reaches to the left", () => {
  const frame = fitCutout({ width: 1200, height: 1200 }, { width: 750, height: 900 }, 0.2);
  assert.deepEqual(frame, { width: 900, height: 900, left: -150, top: 0 });
  assert.equal(fitCutout({ width: 1200, height: 1200 }, { width: 750, height: 900 }, 1).width, 900);
});

test("a cut-out that is bright under the words becomes smaller and stands on the lower edge", () => {
  const place = { width: 750, height: 900 };
  assert.deepEqual(fitCutout({ width: 1200, height: 1200 }, place, 0), {
    width: 750,
    height: 750,
    left: 0,
    top: 150,
  });
  assert.deepEqual(fitCutout({ width: 1200, height: 1200 }, place, 0.0625), {
    width: 800,
    height: 800,
    left: -50,
    top: 100,
  });
});

test("the quiet part ends at the first bright column", () => {
  assert.equal(quietShare([0, 60, 200, 0, 0, 20, 220, 0], 4), 0.5);
  assert.equal(quietShare([0, 0, 0, 0], 2), 1);
  assert.equal(quietShare([255, 0], 2), 0);
  assert.equal(quietShare([], 4), 0);
  assert.equal(quietShare([], 0), 0);
});

test("one small light does not end the quiet part", () => {
  const column = Array.from({ length: 100 }, (_, row) => (row === 40 ? 255 : 10));
  assert.equal(quietShare(column, 1), 1);
});

test("a transparent pixel is dark on black", () => {
  assert.equal(greyOnBlack([255, 255, 255, 0]), 0);
  assert.equal(Math.round(greyOnBlack([255, 255, 255, 255])), 255);
});

test("wide pictures are told from tall ones", () => {
  assert.equal(isWidePicture({ width: 1600, height: 900 }), true);
  assert.equal(isWidePicture({ width: 1200, height: 1200 }), false);
  assert.equal(isWidePicture({ width: 1200, height: 0 }), false);
});

test("empty corners make a cut-out", () => {
  assert.equal(isCutout([[255, 255, 255, 0], [3, 3, 3, 255]]), true);
  assert.equal(isCutout([[255, 255, 255, 0], [200, 3, 3, 255]]), false);
  assert.equal(isCutout([]), false);
});

test("names are measured by their characters", () => {
  assert.equal(nameWidth(""), 0);
  assert.equal(nameWidth("夜狐"), 2);
  assert.ok(nameWidth("NIGHT") > nameWidth("night"));
});

test("short names are large, long names keep to their column", () => {
  assert.equal(nameSize("夜狐", 320), 92);
  assert.equal(nameSize("月面工房外套", 320), 54);
  assert.equal(nameSize("a very long product name that a shop likes to write out in full", 320), 33);
});

test("a name without a picture fills its place", () => {
  assert.equal(posterNameSize("光", { width: 1000, height: 600 }), 320);
  const long = posterNameSize("極光髮飾與發光耳環套組", { width: 1000, height: 500 });
  assert.ok(long > 100 && long < 200);
  assert.equal(posterNameSize("x".repeat(400), { width: 300, height: 100 }), 33);
});

test("file names break after their marks and never inside a word", () => {
  assert.deepEqual(nameParts("hair_pack_03.zip"), ["hair_", "pack_", "03.", "zip"]);
  assert.deepEqual(nameParts("夜狐 Ember"), ["夜狐 Ember"]);
  assert.deepEqual(nameParts(""), []);
  const place = { width: 256, height: 260 };
  assert.ok(posterNameSize("hair_pack_03.zip", place) * nameWidth("pack_") <= place.width);
  assert.ok(posterNameSize("Halcyon", place) * nameWidth("Halcyon") <= place.width);
});

test("a name in a square gets the size that measuring the square would give", () => {
  const side = 280;
  const units: Record<string, number> = { px: 1, cqw: (side - 32) / 100, cqh: (side - 14) / 100 };
  /** Works out min(), max(), + - * and the units of the rule. */
  const resolve = (rule: string) =>
    Number(
      new Function(
        "min",
        "max",
        `return ${rule.replace(/([\d.]+)(px|cqw|cqh)/g, (_, value, unit) => String(value * units[unit]))}`,
      )(Math.min, Math.max),
    );

  for (const name of ["Fox", "桔梗用ドレス", "Long_File_Name_v1.2.3_final", "A very long name of many short words", ""]) {
    const measured = Math.min(posterNameSize(name, { width: side - 32, height: side - 28 }), 96);
    assert.ok(Math.abs(resolve(tileNameSize(name)) - measured) <= 1, name);
  }
});
