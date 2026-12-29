import { defineConfig } from "astro/config";
import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import icon from "astro-icon";
import { editorialLight } from "./src/utils/editorialShikiTheme";
import { rehypeCodeBlock } from "./src/utils/rehype-code-block";
import { rehypeImageAttrs } from "./src/utils/rehype-image-attrs";
import { rehypeTableWrap } from "./src/utils/rehype-table-wrap";
import { SITE_URL } from "./src/consts";

// https://astro.build/config
export default defineConfig({
  site: SITE_URL,
  output: "static",
  // /timeline 已并入关于页的动态区、/collection 已并入关于页的拾集区
  // （src/pages/about.astro）：静态产物生成 meta-refresh 页，旧外链与已收录 URL 不丢
  redirects: {
    "/timeline": "/about/#feed",
    "/collection": "/about/#collection",
  },
  // 静态站点全量预取：hover 时拉取目标页，导航点击近乎即时换页（配合 <ClientRouter />）
  prefetch: { prefetchAll: true, defaultStrategy: "hover" },
  server: {
    // 固定监听所有网卡:局域网内可直接通过本机 IP 访问开发服务器
    host: true,
  },
  integrations: [mdx(), sitemap(), icon()],
  markdown: {
    shikiConfig: {
      theme: editorialLight,
    },
    rehypePlugins: [rehypeCodeBlock, rehypeImageAttrs, rehypeTableWrap],
  },
  vite: {
    plugins: [tailwindcss()],
    optimizeDeps: {
      // d3-force 只被 GraphView 的动态 import 引用，扫描器发现得晚；
      // 不预构建的话，中途重新优化会让已打开的页面拿到 504 Outdated Optimize Dep
      include: ["d3-force"],
      // unkernel 的 wasm 与入口同目录加载，预构建会把它挪走导致找不到内核
      exclude: ["unkernel"],
    },
    build: {
      rollupOptions: {
        // pagefind.js 是构建后生成在 dist/pagefind/ 的运行时文件，
        // 必须保持为运行时动态导入，不能被 rollup 静态解析
        external: ["/pagefind/pagefind.js"],
      },
    },
  },
});
