import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fromJuntakParseResponse as adapt } from "./vanilla/juntak-bbox-viewer.js";

test("waybill preserves source coordinates and unknown confidence", () => {
  const data = JSON.parse(
    readFileSync(new URL("./demo/sample-data.json", import.meta.url), "utf8"),
  );
  const { pages, items } = adapt(data);
  assert.equal(pages.length, 2);
  assert.equal(items.filter((i) => i.kind === "cell").length, 23);
  assert.deepEqual(items[0].bbox, data.pages[0].tables[0].cells[0].source_bbox);
  assert.equal(items[0].confidence, undefined);
  assert.equal(items.at(-1).page, 2);
});
const bbox = [1, 2, 3, 4];
const loc = { page: 1, page_width: 612, page_height: 792, bbox };
test("diff keeps revisions separate and omits ungrounded changes", () => {
  const data = {
    changes: [
      { old_loc: loc, old_text: "deleted" },
      { new_loc: loc, new_text: "added" },
      { new_text: "no coordinates" },
    ],
  };
  assert.deepEqual(
    adapt(data, ["new.webp"]).items.map((i) => i.value),
    ["added"],
  );
  assert.deepEqual(
    adapt(data, ["old.webp"], "old").items.map((i) => i.value),
    ["deleted"],
  );
});
test("audit uses supplied dimensions and skips metadata", () => {
  const report = {
    fake_redaction_boxes: [{ page: 1, bbox, hidden_char_count: 7 }],
    metadata_leaks: ["author"],
  };
  const { pages, items } = adapt(report, [{ imageUrl: "audit.webp", width: 612, height: 792 }]);
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, "leak");
  assert.equal(items[0].value, "7 hidden characters");
  assert.equal(pages[0].width, 612);
});
