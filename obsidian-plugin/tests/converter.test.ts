import { test } from "node:test";
import assert from "node:assert/strict";
import { convertBody, addToLinkMap, type LinkMap } from "../src/converter";

function mapWith(): LinkMap {
  const m: LinkMap = new Map();
  addToLinkMap(m, { aliases: ["捡垃圾之旅"], slug: "nas-junk-hunting" });
  return m;
}

test("wikilink 命中 linkMap 转站内链接", () => {
  const r = convertBody("见 [[捡垃圾之旅]] 一文", mapWith());
  assert.equal(r.text, "见 [捡垃圾之旅](/blog/nas-junk-hunting/) 一文");
  assert.deepEqual(r.errors, []);
});

test("wikilink 别名保留显示文字", () => {
  const r = convertBody("[[捡垃圾之旅|那篇]]", mapWith());
  assert.equal(r.text, "[那篇](/blog/nas-junk-hunting/)");
});

test("wikilink 未命中原样保留并警告", () => {
  const r = convertBody("[[不存在的笔记]]", mapWith());
  assert.equal(r.text, "[[不存在的笔记]]");
  assert.equal(r.warnings.length, 1);
});

test("本地附件嵌入报错并报行号", () => {
  const r = convertBody("第一行\n![[photo.png]]", mapWith());
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /第 2 行/);
});

test("Obsidian 注释被移除", () => {
  const r = convertBody("正文%%私下备注%%继续", mapWith());
  assert.equal(r.text, "正文继续");
});

test("代码块与行内代码内不处理", () => {
  const body = "```\n[[捡垃圾之旅]] %%x%%\n```\n`[[捡垃圾之旅]]`";
  const r = convertBody(body, mapWith());
  assert.equal(r.text, body);
  assert.deepEqual(r.warnings, []);
});

test("高亮转 mark，本地图片警告、外链不警告", () => {
  const r = convertBody("==重点== ![图](local.png) ![图](https://img.snarkm.com/a.png)", mapWith());
  assert.match(r.text, /<mark>重点<\/mark>/);
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0], /local\.png/);
});

test("addToLinkMap 无 slug 不登记、已有键不覆盖", () => {
  const m: LinkMap = new Map();
  addToLinkMap(m, { aliases: ["甲"] });
  assert.equal(m.size, 0);
  addToLinkMap(m, { aliases: ["甲"], slug: "a" });
  addToLinkMap(m, { aliases: ["甲"], slug: "b" });
  assert.equal(m.get("甲"), "a");
});
