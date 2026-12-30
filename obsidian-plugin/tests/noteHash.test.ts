import { test } from "node:test";
import assert from "node:assert/strict";
import { noteContentHash } from "../src/noteHash";

test("相同内容哈希相同、改动后不同", async () => {
  const a = await noteContentHash("---\ntitle: x\n---\n正文");
  const b = await noteContentHash("---\ntitle: x\n---\n正文");
  const c = await noteContentHash("---\ntitle: x\n---\n正文改");
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^[0-9a-f]{64}$/);
});
