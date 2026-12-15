// 构建并安装/更新 Obsidian 插件到指定 vault：
//   npm run plugin:install -- /path/to/ObsidianVault
// 也可设置环境变量 OBSIDIAN_VAULT 后直接 npm run plugin:install。
// 产物复制到 <vault>/.obsidian/plugins/<manifest.id>/；Obsidian 需重新加载插件。
import { cpSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = join(root, "obsidian-plugin", "dist");
const files = ["main.js", "manifest.json", "styles.css"];

if (!files.every((f) => existsSync(join(distDir, f)))) {
  console.error("找不到 obsidian-plugin/dist 产物，请先执行：npm run plugin:build");
  process.exit(1);
}

const input = process.argv[2] ?? process.env.OBSIDIAN_VAULT;
if (!input) {
  console.error(
    "用法：npm run plugin:install -- /path/to/ObsidianVault\n" +
      "或设置环境变量 OBSIDIAN_VAULT=/path/to/ObsidianVault",
  );
  process.exit(1);
}

const target = resolve(input.replace(/^~(?=$|\/)/, homedir()));
const manifest = JSON.parse(readFileSync(join(distDir, "manifest.json"), "utf8"));
const pluginId = String(manifest.id);

// 允许传 vault 根目录，或直接传插件目录
let pluginDir;
if (existsSync(join(target, ".obsidian"))) {
  pluginDir = join(target, ".obsidian", "plugins", pluginId);
} else if (existsSync(join(target, "manifest.json")) || target.endsWith(pluginId)) {
  pluginDir = target;
} else {
  console.error(`不是 Obsidian vault（找不到 ${join(target, ".obsidian")}），也不是插件目录：${target}`);
  process.exit(1);
}

mkdirSync(pluginDir, { recursive: true });
for (const file of files) {
  cpSync(join(distDir, file), join(pluginDir, file));
}

console.log(`已安装 ${pluginId} v${manifest.version} → ${pluginDir}`);
console.log("在 Obsidian 中重新加载该插件（或重启 Obsidian）后生效。");
