import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildFrontmatter,
  flipDraft,
  stripFrontmatter,
  parseFrontmatter,
  readNoteProps,
} from "../src/frontmatter";

const base = { tags: [] as string[], graphLinks: [] as string[] };

test("posts frontmatter 含 title/date/excerpt/slug/draft", () => {
  const fm = buildFrontmatter("posts", {
    ...base, title: "标题", date: "2026-12-30", excerpt: "摘要", slug: "hello",
  });
  assert.match(fm, /^---\n/);
  assert.match(fm, /title: "标题"/);
  assert.match(fm, /date: 2026-12-30/);
  assert.match(fm, /excerpt: "摘要"/);
  assert.match(fm, /slug: "hello"/);
  assert.match(fm, /draft: false/);
});

test("moments 不写 excerpt/slug，写 type", () => {
  const fm = buildFrontmatter("moments", { ...base, date: "2026-12-30", type: "diary" });
  assert.doesNotMatch(fm, /excerpt:/);
  assert.doesNotMatch(fm, /slug:/);
  assert.match(fm, /type: "diary"/);
});

test("默认值不写：featured 仅 true 写、dropCap 仅 false 写", () => {
  const a = buildFrontmatter("posts", { ...base, title: "t", date: "2026-12-30", excerpt: "e", slug: "s" });
  assert.doesNotMatch(a, /featured:/);
  assert.doesNotMatch(a, /dropCap:/);
  const b = buildFrontmatter("posts", {
    ...base, title: "t", date: "2026-12-30", excerpt: "e", slug: "s", featured: true, dropCap: false,
  });
  assert.match(b, /featured: true/);
  assert.match(b, /dropCap: false/);
});

test("lock/bgm/graph 嵌套块", () => {
  const fm = buildFrontmatter("moments", {
    ...base, date: "2026-12-30", lockQuestion: "谜面", lockAnswer: "长答案",
    bgmSrc: "https://x/y.mp3", graphLinks: ["a-post"],
  });
  assert.match(fm, /lock:\n  question: "谜面"\n  answer: "长答案"/);
  assert.match(fm, /bgm:\n  src: "https:\/\/x\/y\.mp3"/);
  assert.match(fm, /graph:\n  links:\n    - "a-post"/);
});

test("flipDraft 替换与插入", () => {
  assert.match(flipDraft("---\ntitle: x\ndraft: false\n---\n正文", true), /draft: true/);
  assert.match(flipDraft("---\ntitle: x\n---\n正文", true), /^---\ndraft: true\ntitle: x\n---/);
  assert.equal(flipDraft("无 frontmatter", true), "无 frontmatter");
});

test("stripFrontmatter 与 parseFrontmatter 往返", () => {
  const text = buildFrontmatter("posts", {
    ...base, title: "标题", date: "2026-12-30", excerpt: "摘要", slug: "hello", tags: ["甲", "乙"],
  }) + "正文内容";
  assert.equal(stripFrontmatter(text), "正文内容");
  const { fm, body } = parseFrontmatter(text);
  assert.equal(fm.title, "标题");
  assert.equal(body, "正文内容");
});

test("readNoteProps 兜底类型", () => {
  const p = readNoteProps({ title: " t ", tags: "甲,乙", draft: "true" });
  assert.equal(p.title, "t");
  assert.deepEqual(p.tags, ["甲", "乙"]);
  assert.equal(p.draft, true);
});
