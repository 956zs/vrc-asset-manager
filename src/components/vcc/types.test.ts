import assert from "node:assert/strict";
import { test } from "node:test";

import { filterPackages, isNewerVersion, isProtectedRepository, packageName } from "./types.ts";

const item = (package_id: string, installed: boolean, requested: string | null, available: boolean) => ({
  package_id,
  display_name: null,
  requested_version: requested,
  installed_version: installed ? "1.0.0" : null,
  latest_version: "1.0.0",
  source: null,
  installed,
  available,
});
const packages = [
  item("installed", true, "1.0.0", true),
  item("missing", false, "1.0.0", false),
  item("offered", false, null, true),
];
const ids = (filter: Parameters<typeof filterPackages>[1]) =>
  filterPackages(packages, filter).map((entry) => entry.package_id);

test("every filter shows its own packages", () => {
  assert.deepEqual(ids("installed"), ["installed"]);
  assert.deepEqual(ids("missing"), ["missing"]);
  assert.deepEqual(ids("available"), ["offered"]);
  assert.equal(ids("all").length, 3);
  assert.deepEqual(filterPackages([], "installed"), []);
});

test("a package without a name shows its id", () => {
  assert.equal(packageName(packages[0]), "installed");
  assert.equal(packageName({ ...packages[0], display_name: "Avatars" }), "Avatars");
});

test("newer versions are found by their numbers", () => {
  assert.equal(isNewerVersion("3.10.0", "3.9.2"), true);
  assert.equal(isNewerVersion("3.9.2", "3.10.0"), false);
  assert.equal(isNewerVersion("3.7", "3.7.0"), false);
  assert.equal(isNewerVersion("1.0.0", "1.0.0-beta.2"), true);
  assert.equal(isNewerVersion("1.0.0-beta.10", "1.0.0-beta.2"), true);
  assert.equal(isNewerVersion("1.0.0-beta.2", "1.0.0"), false);
  assert.equal(isNewerVersion("1.0.0+2", "1.0.0"), false);
});

test("an unknown or odd version is never newer", () => {
  assert.equal(isNewerVersion(null, "1.0.0"), false);
  assert.equal(isNewerVersion("1.0.0", null), false);
  assert.equal(isNewerVersion("file:../sdk", "1.0.0"), false);
  assert.equal(isNewerVersion("", ""), false);
});

test("the repositories of VRChat stay", () => {
  const repository = { id: 1, name: "", url: "https://packages.vrchat.com/official?download", created_at: "", updated_at: "" };
  assert.equal(isProtectedRepository(repository), true);
  assert.equal(isProtectedRepository({ ...repository, url: "https://vpm.example.com/index.json" }), false);
});
