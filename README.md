# Snark

一个基于 **Astro 5** 的个人博客，编辑风（Editorial）排版，主打「期刊 / 杂志」式的阅读体验。支持全文搜索、文章关系图谱、背景音乐、评论，以及通过 Pages CMS 在手机上发文。

> 写给多年后的自己，也写给现在的自己——关于写作、技术，以及缝隙之间的反思。

---

## 技术栈

| 类别 | 选型 |
| --- | --- |
| 框架 | [Astro](https://astro.build) 5（`output: static`，纯静态） |
| 样式 | Tailwind CSS v4（`@tailwindcss/vite`，主题令牌见 `editorial.css` 的 `@theme`） |
| 内容 | Content Collections + MDX（`@astrojs/mdx`） |
| 搜索 | [Pagefind](https://pagefind.app)（构建后生成索引） |
| 图标 | [astro-icon](https://github.com/withastro/astro-icon) + `@iconify-json/mdi` |
| 关系图谱 | `d3-force`（动态导入，客户端渲染 SVG） |
| 评论 | [Giscus](https://giscus.app)（GitHub Discussions 驱动） |
| 部署 | Cloudflare Pages（`git push` 即自动构建；`public/_headers` 管安全头与缓存头） |
| 校验 | `astro check`（`npm run check`，内容集合类型 + 组件脚本） |

---

## 主题特色

这是一个**编辑风 / 期刊风**主题，整体气质像一本排版讲究的纸质杂志：

- **字体与色彩**：标题与正文统一用无衬线 `Source Sans 3` + 系统中文无衬线；纸张底色 `#F9F8F6`、墨色 `#1C1C1C`、点缀色砖红 `#A63A2B`。
- **固定装饰框**：大屏下页面四周有一圈细线边框，顶部为砖红强调线；左侧竖排写着 `SNARK · EDITORIAL JOURNAL`。
- **首页报头头条 + 双栏版面**：最新一篇以「本期头条」大字呈现（附 Vol 刊号与坚持天数），右侧独立栏承载关于卡（个人信息 + GitHub 贡献热力图）、纪事、标签——全程不依赖封面图维护。
- **首字下沉（drop-cap）**：文章正文首段首字下沉，`dropCap: false` 可关闭。
- **阅读时长**：`readingTime` 工具对中英混排做智能估算（中文 ~300 字/分，英文 ~200 词/分）。
- **右侧目录（TOC）**：文章页右侧 sticky 目录，带滚动高亮（scroll-spy）；移动端变为右侧抽屉。
- **滚动入场动画**：`.reveal`（淡入）与 `.mask-reveal`（擦除）在元素进入视口时触发。
- **客户端视图过渡**：基于 Astro `ViewTransitions`，站内跳转无刷新。
- **背景音乐（MiniPlayer）**：右下角迷你播放器，支持单曲循环、淡入淡出、切后台自动暂停、回前台恢复。
- **关系图谱**：独立 `/graph` 页用 `d3-force` 力导向图呈现文章/人物/事件的关联，支持拖拽、滚轮缩放、点击查看详情、放大全屏；正文里的 `[[维基链接]]` 会自动连边。
- **全文搜索**：`Cmd/Ctrl + K` 唤起搜索弹窗，由 Pagefind 提供（需先构建出索引）。
- **GitHub 贡献热力图**：首页关于卡内展示，构建期拉取（GraphQL/公开抓取双路径）。

---

## 目录结构

```
src/
├── consts.ts                站点常量：站名、头像、URL、创站日、默认 BGM
├── content.config.ts        两个内容集合的 Zod schema（posts / moments）
├── content/                MDX 内容（详见下方「内容模型」）
│   ├── posts/              文章
│   └── moments/            纪事：person/event（人物·事件）+ diary（日记）三类
├── layouts/
│   ├── BaseLayout.astro    HTML 骨架：<head> SEO/OG/RSS、导航、搜索、页脚、
│   │                        ViewTransitions、无障碍「跳至主内容」
│   └── Sidebar.astro       文章页布局：正文 + 右侧目录 / 相关文章 / 评论 / 上下篇
├── components/
│   ├── Nav.astro          顶部导航（桌面 + 移动端抽屉，抽屉裁剪在视口内防溢出）
│   ├── Footer.astro        页脚
│   ├── GraphView.astro     关系图谱（d3-force，可拖拽缩放，详情面板）
│   ├── ContributionHeatmap.astro GitHub 贡献热力图渲染
│   ├── MiniPlayer.astro    背景音乐播放器（Web Component）
│   ├── SearchModal.astro   搜索弹窗（Pagefind，Cmd/Ctrl+K）
│   ├── Giscus.astro        评论区（主题 CSS 同源输出，点击「加载评论」才请求）
│   ├── TagCloud.astro      标签云（可复用，按计数排序）
│   ├── PrevNext.astro      文章上下篇导航
│   ├── BackToTop.astro     回到顶部
│   └── MiniGraph.astro     文章页相关文章迷你图谱
├── pages/
│   ├── index.astro         首页：报头头条 + 双栏（近期笔墨 | 关于/纪事卡）
│   ├── timeline.astro      纪事：单条时间线（person/event/diary 混排，
│   │                        点轴点展开正文，右侧固定时间轴）
│   ├── graph.astro         关系图谱（独立页，整页宽）
│   ├── archive.astro       归档（标签云 + 按年文章列表，已合并原 /tags）
│   ├── blog/[slug].astro   文章详情（调用 Sidebar 布局）
│   ├── tags/[tag].astro    标签筛选页
│   ├── 404.astro           自定义 404
│   ├── rss.xml.ts          RSS 订阅源
│   ├── robots.txt.ts       robots 协议
│   ├── giscus-theme.css.ts Giscus 主题 CSS（同源、带 CORS，供 giscus iframe 拉取）
│   └── tags/index.astro    标签总览页
├── styles/
│   ├── editorial.css       设计令牌（@theme）+ 全局/排版/Prose 样式
│   ├── fonts.css           字体 @font-face（本地 woff2）
│   └── giscus-theme.css    Giscus 暗/亮主题变量
├── types/
│   └── d3-force.d.ts       无类型第三方模块的最小声明
└── utils/
    ├── urls.ts             站内 URL 统一出口（尾斜杠、文章 slug、标签 slug）
    ├── readingTime.ts      中英混排阅读时长估算
    ├── graphData.ts        关系图谱节点/连线聚合（posts + moments）
    ├── rehype-code-block.ts 代码块加复制按钮
    ├── rehype-image-attrs.ts 图片补 lazy/decoding/alt
    └── contributions.ts    GitHub 贡献热力图取数（GraphQL/公开抓取）

public/
├── fonts/                 本地字体（Source Sans 3 woff2）
├── images/                头像、关系图谱图标、OG 分享图（og-default.png）、touch icon
├── _headers               Cloudflare Pages 响应头（安全头 + 静态资源长缓存）
└── favicon.svg

.pages.yml                 Pages CMS 配置（posts / moments 两个集合）
```

---

## 内容模型

内容以 MDX 文件存放在 `src/content/`，由 `content.config.ts` 定义字段。

### `posts`（文章）
| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `title` | string | 标题 |
| `date` | date | 发布日期 |
| `excerpt` | string | 摘要 |
| `slug` | string? | 链接短名，决定 `/blog/<slug>`（CMS 发文时填写） |
| `heroImage` | string? | 图 URL（可选；已不渲染为文章封面，仅用于分享卡 `og:image` 与图谱节点头像） |
| `articleLayout` | `"sidebar"` | 目前仅 sidebar 一种版式 |
| `tags` | string[] | 标签 |
| `draft` | boolean | 草稿（`true` 不发布） |
| `featured` | boolean | 置顶 |
| `bgm` | `{ src, title }?` | 该文专属背景音乐 |
| `graph` | `{ name?, avatar?, enabled? }?` | 关系图谱配置（`enabled:false` 可把该文排除出图谱） |

### `moments`（纪事）
统一承载三类时间线内容，`type: person|event|diary`：
- **person（人物）/ event（事件）**：回顾型人生节点，通常带 `title`/`excerpt`，可选 `graph` 配置——它们进关系图谱（/graph）与归档；
- **diary（日记）**：日常流水，`title`/`excerpt` 可留空（缺省用日期作展示标题），**不进图谱 / 归档 / RSS**，只在纪事页时间线展示（轴上为方点、标签「日记」）；
- 三类共用字段：`date`（必填，记录当天）、`draft`，可选 `bgm`/`heroImage`。在纪事页点开节点时若有 `bgm` 会播放专属曲目。
- **内容加密（可选，三类通用）**：加 `lock: { question, answer }` 后，正文在构建时用 AES-256-GCM 加密成密文（**明文不进源码/产物**），网页上只显示「谜面 question」，输对 `answer` 才在浏览器本地解密显示。因明文不落产物、这是**真加密**；但密文+谜面仍在页面里，答案若过短可被离线破解，务必用长且独特的答案。解锁后以纯文本展示（不重建 MDX 排版）。

### 区别（一句话）
- **posts** = 完整可独立访问的长文章：有自己的 URL（`/blog/<slug>`）、标签、侧边栏目录、相关文章与评论。
- **moments**（person/event）= 回顾型人生节点，无独立页面，在纪事页时间线与关系图谱（/graph）里看。
- **moments**（diary）= 每日流水账，频率高、可长可短，只混排在纪事页时间线（方点标记）。

| 维度 | posts | moments (person/event) | moments (diary) |
| --- | --- | --- | --- |
| 独立页面 | ✅ `/blog/<slug>` | ❌ 仅纪事/图谱 | ❌ 仅纪事时间线 |
| 首页形态 | 头条 + 目录 | 右栏纪事卡 | 右栏纪事卡（方点） |
| 关系图谱 | 节点跳 `/blog` | ✅ 节点 | ❌ 不入图 |
| 归档 | ✅ | ✅ | ❌ |
| 标签页 / RSS | ✅ | ❌ | ❌ |
| 关键字段 | `slug`/`tags`/`featured`… | `type`(person/event) + title/excerpt | `type: diary`，title? |

---

## 本地开发

```bash
npm install
npm run dev      # 开发模式 http://localhost:4321
npm run build    # 构建 + 生成 Pagefind 搜索索引（输出到 dist/）
npm run preview  # 预览构建结果（含搜索索引）
```

搜索功能依赖 `npm run build` 阶段生成的 Pagefind 索引，因此本地 `dev` 模式下搜索弹窗会提示「索引尚未生成」，属正常现象。

---

## 用 CMS 在手机上发文（Pages CMS）

本仓库已内置 `.pages.yml`，可直接用 [Pages CMS](https://pagescms.org) 在浏览器（含手机）里编辑内容：

1. 打开 https://pagescms.org ，用 GitHub 登录，绑定本仓库 `emyia2001/Blog`。
2. 左侧出现「文章」「纪事」集合：文章是长文；纪事新建时选类型（人物 / 事件 / 日记）即可。保存会自动提交到仓库并触发 Cloudflare 重新构建。
3. 新建文章时填写「链接 slug」（英文短名，决定 `/blog/<slug>`）；纪事填「日期」即"记录当天"。

> 注意：`.pages.yml` 与 `content.config.ts` 是**双份 schema**，需保持一致——改了 `content.config.ts` 的字段（尤其是类型 / 枚举），记得同步 `.pages.yml`，否则 CMS 新建的文章可能与 Zod 校验不符导致构建失败。

---

## 用 Obsidian 发布（Snark 博客 插件）

在 Obsidian 里写作并直接发布：`obsidian-plugin/` 是随本仓库维护的 Obsidian 插件，把 vault 笔记按 `content.config.ts` 的 schema 转成 mdx、单文件提交到 main，触发 Actions 构建上线；同时支持纪事（含 lock/bgm）、友链与拾集可视化管理、远端内容自动拉取、冲突对比、Callout/高亮转换，并可从仓库 `obsidian-plugin/dist` 自更新。安装与使用见 [obsidian-plugin/README.md](obsidian-plugin/README.md)。也可在仓库根目录执行 `npm run plugin:install -- /path/to/你的ObsidianVault` 构建并安装。

---

## 自定义要点

- **站点信息**：`src/consts.ts` 里改 `SITE_NAME` / `SITE_DESCRIPTION` / `SITE_URL` / `SITE_AVATAR`（首页关于卡与图谱中心节点头像）/ `SITE_CREATED`（创站天数起点）/ `SITE_BGM`（默认背景音乐）。
- **设计令牌**：`src/styles/editorial.css` 顶部的 `@theme` 集中定义了配色（`--color-ed-*`）与字体（`--font-sans`；`--font-serif` 保留为兼容令牌，现指向同一无衬线栈），改这里即可换肤。
- **导航 / 社交**：导航项在 `src/components/Nav.astro`（首页/纪事/图谱/归档，无「关于」——个人信息并入首页右栏，随感与独立日记板块已移除、日记作为纪事的 diary 类型混排进纪事页时间线）；社交图标在首页右栏关于卡（`astro-icon` + mdi，见 `SITE_SOCIAL`）。
- **评论**：`Giscus.astro` 默认指向 `emyia2001/comment` 仓库，换成自己的仓库需同步 `data-repo` / `data-repo-id` / `data-category-id`。

---

© Snark — 随笔 · 技术 · 生活
