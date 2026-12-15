import type { App, TFile } from "obsidian";
import { parseFrontmatter } from "./frontmatter";
import {
  BLOG_HASH_PROP,
  BLOG_IMAGES_PROP,
  BLOG_NOTE_HASH_PROP,
  BLOG_PATH_PROP,
  sha256Hex,
} from "./utils";

/** 插件自己维护的 frontmatter 字段：不计入“本地内容是否改过”的指纹 */
const PLUGIN_PROPS = new Set<string>([
  BLOG_PATH_PROP,
  BLOG_HASH_PROP,
  BLOG_NOTE_HASH_PROP,
  BLOG_IMAGES_PROP,
]);

function normalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeValue);
  if (value && typeof value === "object") {
    const src = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(src).sort()) {
      if (src[key] !== undefined) out[key] = normalizeValue(src[key]);
    }
    return out;
  }
  return value;
}

/**
 * 本地笔记内容指纹（属性 + 正文，排除插件自己写回的属性）。
 * 用来判断远端更新时，本地笔记是否也被用户改过；属性按 key 排序后序列化，
 * 避免 YAML 字段顺序变化造成误判。
 */
export async function noteContentHash(text: string): Promise<string> {
  const { fm, body } = parseFrontmatter(text);
  const clean: Record<string, unknown> = {};
  for (const key of Object.keys(fm).sort()) {
    if (!PLUGIN_PROPS.has(key)) clean[key] = normalizeValue(fm[key]);
  }
  const normalizedBody = body.replace(/\r\n/g, "\n").replace(/^\n+/, "").replace(/\n+$/, "");
  return sha256Hex(JSON.stringify({ fm: clean, body: normalizedBody }));
}

/** 把当前本地笔记内容指纹写回 blog-note-hash 属性 */
export async function stampNoteHash(app: App, file: TFile): Promise<void> {
  const text = await app.vault.read(file);
  const hash = await noteContentHash(text);
  const { fm } = parseFrontmatter(text);
  if (fm[BLOG_NOTE_HASH_PROP] === hash) return;
  await app.fileManager.processFrontMatter(file, (props: Record<string, unknown>) => {
    props[BLOG_NOTE_HASH_PROP] = hash;
  });
}
