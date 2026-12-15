import { Notice } from "obsidian";

/** 与仓库 .pages.yml 的 slug 校验规则保持一致 */
export const SLUG_RE = /^[a-z0-9-]+$/;

/** 笔记属性里记录仓库路径的属性名（发布后写回，作为更新/撤回的锚点） */
export const BLOG_PATH_PROP = "blog-path";

/** 笔记属性里记录上次同步/发布内容指纹的属性名（同步时识别远端是否被其他端改过） */
export const BLOG_HASH_PROP = "blog-hash";

/** 笔记属性里记录本地笔记内容的指纹（自动同步时判断本地是否也有改动） */
export const BLOG_NOTE_HASH_PROP = "blog-note-hash";

/** 笔记属性里记录本篇曾上传到 R2 的对象 key 列表（单篇清理未引用图片的依据） */
export const BLOG_IMAGES_PROP = "blog-images";

/** vault 内同步目录的固定分层名（与 sync.ts 的目录拼装保持一致） */
export const POSTS_DIR_NAME = "文章";
export const MOMENTS_DIR_NAME = "动态";
/** 旧版同步目录名：继续识别，已有笔记不迁移 */
export const LEGACY_MOMENTS_DIR_NAME = "纪事";

/**
 * 按笔记在 vault 里的位置推断集合：syncFolder/文章/ → posts，
 * syncFolder/动态/（或旧版 纪事/）→ moments。
 * 不在这两个目录下（如根目录散笔记）返回 null，由调用方决定默认值。
 */
export function kindFromVaultPath(
  path: string,
  syncFolder: string,
): "posts" | "moments" | null {
  const base = syncFolder.trim().replace(/^\/+|\/+$/g, "");
  const p = path.replace(/\\/g, "/");
  const under = (seg: string) => {
    const prefix = base ? `${base}/${seg}/` : `${seg}/`;
    return p.startsWith(prefix) || p.includes(`/${prefix}`);
  };
  if (under(POSTS_DIR_NAME)) return "posts";
  if (under(MOMENTS_DIR_NAME) || under(LEGACY_MOMENTS_DIR_NAME)) return "moments";
  return null;
}

/** 站点长文阈值（与 src/pages/about.astro 的 LONG_BODY_LIMIT 保持一致） */
export const LONG_BODY_LIMIT = 800;

/**
 * 选动态目录：优先沿用 vault 里已有的「动态/」或旧版「纪事/」，
 * 都没有时用「动态/」。避免老 vault 同时出现两套动态文件夹。
 */
export function pickMomentsRoot(
  vault: { getAbstractFileByPath(path: string): unknown },
  syncFolder: string,
): string {
  const base = syncFolder.trim().replace(/^\/+|\/+$/g, "");
  const candidates = [MOMENTS_DIR_NAME, LEGACY_MOMENTS_DIR_NAME].map((name) =>
    [base, name].filter(Boolean).join("/"),
  );
  return candidates.find((p) => vault.getAbstractFileByPath(p)) ?? candidates[0];
}

/** 正文有效长度（去 frontmatter 后由调用方传入，按去空白计） */
export function bodyLength(body: string): number {
  return body.trim().length;
}

/** 仓库内容路径 → 站点锚点（内容 id 去扩展名，如 moment-2026-11-30） */
export function momentAnchor(repoPath: string): string {
  return repoPath.replace(/^.*\//, "").replace(/\.mdx?$/, "");
}

/** 动态条目在站点上的位置（关于页动态流的深链接） */
export function momentWebPath(repoPath: string): string {
  return `/about/#${momentAnchor(repoPath)}`;
}

/** 长文动态的独立详情页 */
export function chronicleWebPath(repoPath: string): string {
  return chroniclePath(momentAnchor(repoPath));
}

/** 由锚点拼详情页路径（未发布时预览用） */
export function chroniclePath(anchor: string): string {
  return `/chronicle/${anchor}/`;
}

/** SHA-256 hex（crypto.subtle 在 Obsidian 渲染进程可用） */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function todayISO(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 归一化各种可能的日期输入（字符串/时间戳）为 YYYY-MM-DD；无法解析返回 null */
export function normalizeDate(value: unknown): string | null {
  if (value instanceof Date && !isNaN(value.getTime())) return fmtDate(value);
  if (typeof value === "number" && isFinite(value)) {
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : fmtDate(d);
  }
  if (typeof value === "string") {
    const s = value.trim();
    if (!s) return null;
    // 纯 YYYY-MM-DD 直接放行（含日期时间截断）
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : fmtDate(d);
  }
  return null;
}

function fmtDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 供 moment-YYYY-MM-DD-HHmm 这类文件名用 */
export function hhmm(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}${pad(d.getMinutes())}`;
}

/** UTF-8 安全的 base64（GitHub Contents API 要求） */
export function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

export function fromBase64(b64: string): string {
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function notice(msg: string, timeout = 6000): void {
  new Notice(msg, timeout);
}

export function errorNotice(msg: string, timeout = 10000): void {
  new Notice(`✗ ${msg}`, timeout);
}

export function successNotice(msg: string, timeout = 8000): void {
  new Notice(`✓ ${msg}`, timeout);
}

/** 取正文第一个非空段落作为摘要预填（剥掉 markdown 记号后截断） */
export function firstParagraph(body: string, max = 90): string {
  const lines = body.split(/\r?\n/);
  let buf: string[] = [];
  for (const line of lines) {
    const t = line.trim();
    if (!t) {
      if (buf.length) break;
      continue;
    }
    if (/^#/.test(t) || /^>/.test(t) || /^[-*+]\s/.test(t) || /^```/.test(t)) {
      if (buf.length) break;
      continue;
    }
    buf.push(t);
  }
  const text = buf.join(" ").replace(/[*_`~[\]]/g, "").trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/**
 * 取正文开头的一级标题（前面允许空行），返回标题文本与去掉该 H1 后的正文。
 * 只认正文开头：正文中间的 H1 不当作标题，避免误删正文小节。
 */
export function splitLeadingH1(body: string): { title: string; body: string } | null {
  const match = body.match(/^(?:\uFEFF)?(?:[ \t]*\r?\n)*[ \t]*#[ \t]+(.+?)[ \t]*(?:\r?\n|$)/);
  if (!match) return null;
  const title = match[1].replace(/[ \t]+#+[ \t]*$/, "").trim();
  if (!title) return null;
  return {
    title,
    body: body.slice(match[0].length).replace(/^\r?\n+/, ""),
  };
}

/** 粗略的 slug 生成：保留标题里的英文/数字（重音转 ASCII），其余字符折叠为连字符。 */
export function slugFromTitle(title: string): string {
  const ascii = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
  return ascii;
}

/** 比较 a/b 两个版本号（忽略前缀 v，缺的段按 0）；返回 -1 / 0 / 1 */
export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/i, "").split(/[.\-+]/).map((s) => parseInt(s, 10) || 0);
  const pb = b.replace(/^v/i, "").split(/[.\-+]/).map((s) => parseInt(s, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

/** 简单的模态框按钮生成 */
export function htmlTag<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
