# 首页车票封面（滚动撕票）+ 关于页（左侧 dock 菜单，内嵌动态流）

## 背景

参考 flowersink.com 的「整屏封面 → 滚动进入内容」概念与「关于页左侧锚点菜单」形态，做两项改动（用户已拍板 4 个决策）：封面做成**车票样式**、**滚动驱动**撕开；关于页左侧 dock 菜单**暂只放「动态」**，现有动态流整体迁入关于页；`/timeline` **重定向**到关于页动态区；车票封面**会话内只出现一次**（sessionStorage）。

## 一、首页车票封面（`src/pages/index.astro`）

### 视觉（editorial 风格，全部复用现有令牌）

```
首屏（100vh，sticky）
│        ┌──────────────────────────┬──────┐
│        │ SNARK · ADMIT ONE（小字） │      │
│        │ Snark（serif 大字）       │ 头像 │ ← 存根
│        │ SITE_DESCRIPTION 一句     │ 检票照│
│        │ 2026.08 创站 · snarkm.com │      │
│        └────────────┊─────────────┴──────┘
│              撕线（竖直虚线+上下半圆缺口+锯齿边）
│                     ⌄ 滚动提示 chevron
```

- 票面文案全部来自现有常量（`consts.ts` 的 `SITE_NAME`/`SITE_DESCRIPTION`/`SITE_CREATED`/`SITE_AVATAR`），**不新增任何说明性文案**（§6.1）；滚动提示只留一个 bounce chevron。
- 票卡：纸白卡片 + hairline 边 + 柔和投影，右 1/4 为存根区（头像），中间竖直撕线 + 打孔缺口；两半的内缘用预定义锯齿 `clip-path` 呈撕裂毛边。

### 交互（滚动驱动 + 会话一次）

- 结构：`main` 内首个区块 → `.ticket-runway`（高约 100vh+90vh）内嵌 `.ticket-cover`（`position: sticky; top: 0; height: 100vh`）；现有首页内容照旧排在其后。
- 脚本：rAF 节流 scroll 处理（仿 `Nav.astro:439-478` 范式）计算进度 `p = scrollY/(runway-100vh)`，写入 `--tear`；所有位移/旋转/透明度/锯齿展开都在 CSS 里 `calc()` 消费这个变量——滚一点撕一点、回滚复原，JS 只写变量。
- 撕开动作：存根右上飘离+旋转，主票左下让位，`p≥0.9` 双方淡出、chevron 消失、cover `pointer-events:none`；`p≥0.98` 写 `sessionStorage["snark-ticket-torn"]`。
- 会话跳过：BaseLayout head 的 `.js` 内联脚本旁加一行 try/catch 内联脚本——`sessionStorage` 有值则给 `<html>` 打 `ticket-gone`；CSS `html.ticket-gone .ticket-runway{display:none}`（换页回首页直接落内容区，无闪跳）；`BaseLayout` 已有的 `astro:after-swap` 监听（L334-338）里补一行同类切换（VT 路径换页也能跳过）。
- 两个豁免必须加：`editorial.css` 的 `html.nav-fast` 段（L944 起）与 `prefers-reduced-motion` 段（L972 起）——nav-fast 时车票不做入场编排直接静态呈现；reduced-motion 时撕开退化为纯透明度渐变（位移/旋转归零）。
- 首页现有统计 count-up 脚本、报头入场编排不动。

## 二、关于页 + 动态流迁入

### 新页 `src/pages/about.astro`（由 timeline.astro 整体迁移）

- `src/pages/timeline.astro`（1879 行）的 frontmatter/HTML/`<style>`/`<script>` **整体搬入** about.astro（不是复制）：脚本强依赖 `#view-timeline`/`#timeline-feed`/`.timeline-point` 等锚点，原样保留 id/class/数据属性，lock 解密、点赞、giscus、MiniPlayer BGM、九宫格、长文入口卡、hash 深链接全部无损。Astro scoped style 随模板一起搬，作用域关系不变。
- 页面结构：`page-head`（h1「关于」）→ **关于区**（头像 + 站名 + 文章/动态/天数统计 + 贡献热力图 `ContributionHeatmap` + `SITE_SOCIAL` 社交图标，样式放大版首页关于卡，frontmatter 里调用 `fetchContributions()`）→ **动态区** `<section id="feed">`（h2「动态」+ 原 timeline 的 rail + 连续信息流整体）→ dock。
- **dock 栏**（桌面端 md+ 显示，移动端隐藏）：左侧 fixed 竖排 dock，数据驱动数组（现在只有一项「动态」，日后加项只改数组）；单项为图标+悬停展开文字的胶囊按钮，macOS dock 式 hover 放大；`<button>` + `scrollIntoView` 平滑滚到 `#feed`（不写 hash，避免干扰 feed 自己的 `tlHistory` 条目深链接系统）；IntersectionObserver 对 `#feed` 做 scroll-spy，feed 进入视口时 dock 项高亮。

### 路由与全站链接更新

- `astro.config.mjs`：加 `redirects: { "/timeline": "/about/#feed" }`（静态产物会生成 meta-refresh 页；若构建验证发现 hash 不生效则回退 `"/about/"`，见验证节）。
- `src/utils/urls.ts` L25：`timeline: "/timeline/"` → `about: "/about/"`。
- `src/components/Nav.astro` L8：导航项「动态」改为「关于」（`ROUTES.about`），激活态/预取逻辑自动生效；首页/归档/拾集/友链不动。
- 其余 `/timeline` 字符串引用改为 `/about/#feed`：`404.astro:26`、`index.astro:170`（动态卡）、`archive.astro:37`；`chronicle/[id].astro:20` 重定向与 `:40`「返回动态」改为 `/about/#<该条锚点>`（feed 深链接脚本原生支持）。
- `GraphView.astro` 的 `timeline:select` 是事件名不是 URL，不动。

### 收尾

- `AGENTS.md` 同步：§1/§3/§4/§6 中「无 /about 页」「动态在 /timeline」「原 about 已并入首页」等描述改为新现实（关于页承载关于+动态、/timeline 为重定向、首页多了车票封面），避免下次 agent 按旧文档工作。

## 涉及文件

| 文件 | 动作 |
|---|---|
| `src/pages/about.astro` | **新建**（timeline 内容整体迁入 + 关于区 + dock） |
| `src/pages/timeline.astro` | **删除**（改重定向） |
| `src/pages/index.astro` | 加车票封面区块/样式/脚本；动态卡链接改 `/about/#feed` |
| `src/layouts/BaseLayout.astro` | head 内联会话跳过脚本 + after-swap 补一行 |
| `astro.config.mjs` / `src/utils/urls.ts` / `src/components/Nav.astro` | 重定向 + ROUTES + 导航项 |
| `src/pages/404.astro` / `src/pages/archive.astro` / `src/pages/chronicle/[id].astro` | 链接更新 |
| `src/styles/editorial.css` | nav-fast / reduced-motion 豁免两条 |
| `AGENTS.md` | 结构描述同步 |

不动的：首页关于卡保留原样（是否瘦身为「关于 →」入口留你后续决定）；`.pages.yml` 无 schema 变更。

## 验证

1. `npm run check`（0 错误）+ `npm run build`（0 报错）；检查 `dist/timeline/index.html` 确为 meta-refresh 且 hash 正确（不正确就改回 `/about/`）；`dist/about/index.html` 含 feed 与 `data-pagefind-body`。
2. `npm run preview` 用浏览器实检：
   - `/`：车票渲染正常（桌面+移动端两种宽度）；滚动驱动撕开/回滚复原；撕到底 sessionStorage 置位；VT 跳走再跳回首页直接落内容区；新开无痕窗口重新出现。
   - `/about`：dock 点击滚动到动态区、feed 可见时高亮；长文入口卡、lock 解密（联动 BGM）、点赞、giscus、九宫格、lightbox、右轴 scroll-spy 全部正常；`/timeline/` 预览下能跳到 `/about/#feed`。
   - 搜索：build 后在 `/` 搜纪事正文关键词能命中（索引源已从 /timeline 换成 /about）。
   - 导航激活态：`/about` 上「关于」高亮；站内跳转后移动端抽屉/搜索/目录仍可点（§7.2 历史回归点）；`/rss.xml`、`/sitemap-index.xml` 正常。
3. `prefers-reduced-motion` 模拟下撕票退化为渐变，无位移跳动。

## 遗留风险

- Astro 静态重定向对 destination 带 `#hash` 的支持需构建实测（已备回退方案）；旧 `/timeline/#<条目>` 深链接重定向后落在动态区顶部而非具体条目。
- 首页多了约 190vh 的滚动行程，BackToTop/滚动进度等现有组件不受影响但需肉眼过一遍。
- 撕票动画参数（行程长度、分离幅度、锯齿形状）实现时会在预览里调到顺眼，最终观感以你验收为准。