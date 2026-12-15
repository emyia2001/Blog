import { MarkdownView, Menu, Notice, Plugin, TFile } from "obsidian";
import { GitHubClient } from "./github";
import { PublishContext, buildStatusLine } from "./publish";
import { DEFAULT_SETTINGS, SnarkSettings, SnarkSettingTab } from "./settings";
import { FriendsModal } from "./modals/FriendsModal";
import { ManagerModal } from "./modals/ManagerModal";
import { CollectionModal } from "./modals/CollectionModal";
import { MemeModal } from "./modals/MemeModal";
import { R2ImagesModal } from "./modals/R2ImagesModal";
import { SyncModal } from "./modals/SyncModal";
import { PublishView, VIEW_TYPE_SNARK_BLOG } from "./panel";
import { buildSyncList, pullIntoVault } from "./sync";
import { compareVersions, pickMomentsRoot, errorNotice, hhmm, todayISO } from "./utils";
import { confirmAsync } from "./modals/ConfirmModal";
import { r2Config } from "./r2";

export default class SnarkBlogCmsPlugin extends Plugin {
  settings: SnarkSettings = { ...DEFAULT_SETTINGS };
  client: GitHubClient = new GitHubClient({ token: "", owner: "", repo: "", branch: "main" });
  private remoteSyncBusy = false;
  private lastAutoSyncAt = 0;
  private lastAutoSyncNoticeKey = "";

  async onload(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
    this.updateClient();
    this.addSettingTab(new SnarkSettingTab(this.app, this));
    this.registerView(VIEW_TYPE_SNARK_BLOG, (leaf) => new PublishView(leaf, this));

    // 唯一的 ribbon 入口：点击弹菜单，菜单里选发布 / 同步 / 管理 / 友链 / 构建
    const ribbon = this.addRibbonIcon("send", "Snark Blog CMS", (e) => this.showRibbonMenu(e));
    ribbon.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      this.showRibbonMenu(e);
    });

    this.addCommand({ id: "new-moment", name: "新建动态", callback: () => void this.createMoment() });
    this.addCommand({ id: "publish-current", name: "打开发布面板", callback: () => this.openPublishPanel() });
    this.addCommand({ id: "manage-published", name: "管理已发布内容", callback: () => this.openManager() });
    this.addCommand({ id: "sync-content", name: "同步博客内容（拉取远端）", callback: () => this.openSync() });
    this.addCommand({
      id: "check-remote",
      name: "检查并拉取远端内容更新",
      callback: () => void this.checkRemoteUpdates(true),
    });
    this.addCommand({
      id: "check-plugin-update",
      name: "检查并更新插件",
      callback: () => void this.checkPluginUpdate(true),
    });
    this.addCommand({ id: "manage-friends", name: "管理友链", callback: () => this.openFriends() });
    this.addCommand({ id: "manage-collection", name: "管理拾集", callback: () => void this.openCollection() });
    this.addCommand({ id: "manage-images", name: "图床图片管理", callback: () => this.openR2Images() });
    this.addCommand({ id: "manage-memes", name: "Meme 图床", callback: () => this.openMemes() });
    this.addCommand({ id: "check-build", name: "查看最近构建", callback: () => void this.checkBuild() });

    this.app.workspace.onLayoutReady(() => {
      if (this.settings.autoSyncRemote) {
        const maybeAutoSync = () => {
          if (!this.settings.autoSyncRemote) return;
          if (Date.now() - this.lastAutoSyncAt < 2 * 60 * 1000) return;
          void this.checkRemoteUpdates(false);
        };
        const timer = window.setTimeout(maybeAutoSync, 3000);
        this.register(() => window.clearTimeout(timer));
        this.registerDomEvent(window, "focus", maybeAutoSync);
      }
      if (this.settings.autoCheckPluginUpdate) {
        const updateTimer = window.setTimeout(() => void this.checkPluginUpdate(false), 6000);
        this.register(() => window.clearTimeout(updateTimer));
      }
    });
  }

  private showRibbonMenu(e: MouseEvent): void {
    const menu = new Menu();
    menu.addItem((item) => item.setTitle("新建动态").setIcon("plus").onClick(() => void this.createMoment()));
    menu.addItem((item) => item.setTitle("打开发布面板").setIcon("send").onClick(() => this.openPublishPanel()));
    menu.addItem((item) => item.setTitle("同步博客内容（拉取远端）").setIcon("refresh-cw").onClick(() => this.openSync()));
    menu.addItem((item) =>
      item
        .setTitle("检查并拉取远端更新")
        .setIcon("cloud-download")
        .onClick(() => void this.checkRemoteUpdates(true)),
    );
    menu.addItem((item) => item.setTitle("检查并更新插件").setIcon("refresh-ccw").onClick(() => void this.checkPluginUpdate(true)));
    menu.addItem((item) => item.setTitle("管理已发布内容").setIcon("list").onClick(() => this.openManager()));
    menu.addItem((item) => item.setTitle("管理友链").setIcon("link").onClick(() => this.openFriends()));
    menu.addItem((item) => item.setTitle("管理拾集").setIcon("library").onClick(() => void this.openCollection()));
    menu.addItem((item) => item.setTitle("图床图片管理").setIcon("image").onClick(() => this.openR2Images()));
    menu.addItem((item) => item.setTitle("Meme 图床").setIcon("smile").onClick(() => this.openMemes()));
    menu.addItem((item) => item.setTitle("查看最近构建").setIcon("activity").onClick(() => void this.checkBuild()));
    menu.addSeparator();
    menu.addItem((item) => item.setTitle("插件设置").setIcon("settings").onClick(() => this.openSettings()));
    menu.showAtMouseEvent(e);
  }

  /** 打开本插件设置页（ribbon 菜单与缺配置提示共用） */
  private openSettings(): void {
    const setting = (this.app as unknown as { setting?: { open(): void; openTabById(id: string): void } }).setting;
    setting?.open();
    setting?.openTabById(this.manifest.id);
  }

  saveSettings(): Promise<void> {
    return this.saveData(this.settings);
  }

  updateClient(): void {
    this.client = new GitHubClient({
      token: this.settings.token,
      owner: this.settings.owner,
      repo: this.settings.repo,
      branch: this.settings.branch,
    });
  }

  ctx(): PublishContext {
    return { app: this.app, settings: this.settings, client: this.client };
  }

  /** 设置页「测试连接」的结果提示 */
  showTransientStatus(msg: string, isError = false): void {
    if (isError) errorNotice(msg);
    else new Notice(`✓ ${msg}`, 8000);
  }

  private configured(): boolean {
    if (!this.settings.token || !this.settings.owner || !this.settings.repo) {
      errorNotice("先在设置里填 GitHub token 与仓库信息");
      this.openSettings();
      return false;
    }
    return true;
  }

  private async activatePublishView(target?: TFile | null): Promise<void> {
    const { workspace } = this.app;
    // 激活面板会抢走焦点，先把目标笔记定下来再开面板
    const targetFile = target ?? workspace.getActiveViewOfType(MarkdownView)?.file ?? null;
    const existing = workspace.getLeavesOfType(VIEW_TYPE_SNARK_BLOG)[0];
    if (existing) {
      (existing.view as PublishView).setTarget(targetFile);
      workspace.revealLeaf(existing);
      return;
    }
    const leaf = workspace.getRightLeaf(false);
    if (!leaf) return;
    await leaf.setViewState({ type: VIEW_TYPE_SNARK_BLOG, active: true });
    (leaf.view as PublishView | null)?.setTarget(targetFile);
    workspace.revealLeaf(leaf);
  }

  /**
   * 新建动态：在动态目录（优先沿用已有的 动态/ 或旧版 纪事/）的当月文件夹生成
   * moment-YYYY-MM-DD-HHmm.md，日期与类型（event）先填好、正文留空；
   * 打开笔记、光标落在正文，并调出发布面板。
   */
  async createMoment(): Promise<void> {
    if (!this.configured()) return;
    const s = this.settings;
    const date = todayISO();
    const root = pickMomentsRoot(this.app.vault, s.syncFolder);
    const dir = [root, date.slice(0, 7)].filter(Boolean).join("/");
    try {
      if (!this.app.vault.getAbstractFileByPath(dir)) {
        await this.app.vault.createFolder(dir);
      }
      const stem = `moment-${date}-${hhmm()}`;
      let path = `${dir}/${stem}.md`;
      for (let n = 2; this.app.vault.getAbstractFileByPath(path); n++) {
        path = `${dir}/${stem}-${n}.md`;
      }
      const file = await this.app.vault.create(
        path,
        `---\ndate: ${date}\ntype: event\n---\n\n`,
      );
      const mdLeaf = this.app.workspace.getLeaf("tab");
      await mdLeaf.openFile(file);
      await this.activatePublishView(file);
      // 面板打开后把焦点还给正文（frontmatter 之后的第一行）
      const view = mdLeaf.view;
      if (view instanceof MarkdownView) {
        try {
          view.editor.setCursor({ line: Math.min(4, view.editor.lineCount() - 1), ch: 0 });
          view.editor.focus();
        } catch {
          // 编辑器尚未就绪时忽略，不影响创建与面板
        }
      }
    } catch (e) {
      errorNotice(String((e as Error).message ?? e));
    }
  }

  private openPublishPanel(): void {
    if (!this.configured()) return;
    void this.activatePublishView();
  }

  private openManager(): void {
    if (!this.configured()) return;
    new ManagerModal(this.app, this.ctx()).open();
  }

  private openSync(): void {
    if (!this.configured()) return;
    new SyncModal(this.app, this.ctx()).open();
  }

  private openFriends(): void {
    if (!this.configured()) return;
    new FriendsModal(this.app, this.ctx()).open();
  }

  private openCollection(): void {
    if (!this.configured()) return;
    new CollectionModal(this.app, this.ctx()).open();
  }

  private openR2Images(): void {
    if (!this.configured()) return;
    new R2ImagesModal(this.app, this.ctx()).open();
  }

  private openMemes(): void {
    if (!this.configured()) return;
    if (!r2Config(this.settings)) {
      errorNotice("先在设置里填齐 R2 各项（Meme 图床走 R2 直传）");
      this.openSettings();
      return;
    }
    new MemeModal(this.app, this.ctx()).open();
  }

  private async checkBuild(): Promise<void> {
    if (!this.configured()) return;
    try {
      const run = await this.client.latestRun();
      const frag = document.createDocumentFragment();
      const line = document.createElement("span");
      line.textContent = `${buildStatusLine(run)}`;
      if (run) {
        line.appendText(`（${new Date(run.createdAt).toLocaleString()}）`);
        const a = document.createElement("a");
        a.textContent = " Actions";
        a.href = run.url;
        a.target = "_blank";
        a.rel = "noopener";
        line.appendChild(a);
      }
      frag.appendChild(line);
      new Notice(frag, 10000);
    } catch (e) {
      errorNotice(String((e as Error).message ?? e));
    }
  }

  private isFileOpen(file: TFile): boolean {
    return this.app.workspace.getLeavesOfType("markdown").some((leaf) => {
      const view = leaf.view;
      return view instanceof MarkdownView && view.file?.path === file.path;
    });
  }

  /**
   * 检查远端 posts/moments 是否领先于 vault，并安全地自动拉取：
   * - 远端新增（本地没有映射）→ 下载为笔记
   * - 远端更新且本地笔记未改动（blog-note-hash 一致、且没在编辑器打开）→ 覆盖本地
   * - 本地也有改动 / 正在打开 / 旧笔记缺指纹 → 不自动覆盖，发通知让用户手动处理
   */
  private async checkRemoteUpdates(manual: boolean): Promise<void> {
    if (this.remoteSyncBusy) return;
    if (!this.settings.token || !this.settings.owner || !this.settings.repo) {
      if (manual) errorNotice("先在设置里填 GitHub token 与仓库信息");
      return;
    }
    this.remoteSyncBusy = true;
    if (!manual) this.lastAutoSyncAt = Date.now();
    try {
      const head = await this.client.getBranchHeadSha();
      if (head && this.settings.lastRemoteSha === head) {
        if (manual) new Notice("远端内容已是最新");
        return;
      }
      const entries = await buildSyncList(this.ctx());
      const needsAttention = entries.filter(
        (e) =>
          e.status === "remote-deleted" ||
          (e.status === "remote-changed" &&
            (e.localChanged !== false || (e.local !== null && this.isFileOpen(e.local)))),
      );
      const safe = entries.filter(
        (e) =>
          e.status === "remote-only" ||
          (e.status === "remote-changed" &&
            e.localChanged === false &&
            !(e.local && this.isFileOpen(e.local))),
      );
      let pulled = 0;
      const failures: string[] = [];
      for (const entry of safe) {
        try {
          entry.local = await pullIntoVault(this.ctx(), entry);
          entry.status = "synced";
          pulled++;
        } catch (e) {
          failures.push(`${entry.path}: ${String((e as Error).message ?? e)}`);
        }
      }
      const unresolved = needsAttention.length > 0 || failures.length > 0;
      if (!unresolved && head) {
        this.settings.lastRemoteSha = head;
        await this.saveSettings();
      }

      const parts: string[] = [];
      if (pulled) parts.push(`已自动拉取 ${pulled} 篇远端更新`);
      if (needsAttention.length)
        parts.push(`${needsAttention.length} 篇远端有更新但本地也有改动/正在打开，需要手动处理`);
      if (failures.length) parts.push(`${failures.length} 篇拉取失败`);
      if (parts.length) {
        const attentionKey = needsAttention.map((e) => e.path).sort().join(",");
        const failureKey = failures.map((f) => f.split(":")[0]).sort().join(",");
        const key = `${head}|${attentionKey}|${failureKey}`;
        if (manual || key !== this.lastAutoSyncNoticeKey) {
          this.lastAutoSyncNoticeKey = key;
          const notice = new Notice(
            `${parts.join("；")}${needsAttention.length ? "。点击打开同步面板" : ""}`,
            12000,
          );
          if (needsAttention.length) {
            notice.noticeEl.style.cursor = "pointer";
            notice.noticeEl.addEventListener("click", () => {
              notice.hide();
              this.openSync();
            });
          }
        }
      } else if (manual) {
        new Notice("远端内容已是最新");
      }
    } catch (e) {
      if (manual) errorNotice(String((e as Error).message ?? e));
      else console.warn("[snark-blog-cms] 自动检查远端更新失败", e);
    } finally {
      this.remoteSyncBusy = false;
    }
  }

  async checkPluginUpdate(manual: boolean): Promise<void> {
    if (!this.settings.token || !this.settings.owner || !this.settings.repo) {
      if (manual) errorNotice("先在设置里填 GitHub token 与仓库信息");
      return;
    }
    try {
      const remoteManifest = await this.client.getContent("obsidian-plugin/dist/manifest.json");
      if (!remoteManifest) {
        if (manual) errorNotice("远端没有 obsidian-plugin/dist/manifest.json；请先构建并提交插件产物");
        return;
      }
      let parsed: { version?: unknown };
      try {
        parsed = JSON.parse(remoteManifest.text);
      } catch {
        throw new Error("远端插件 manifest.json 解析失败");
      }
      const remoteVersion = String(parsed.version ?? "");
      if (!remoteVersion) throw new Error("远端插件 manifest 缺少 version");
      const currentVersion = this.manifest.version;
      if (compareVersions(remoteVersion, currentVersion) <= 0) {
        if (manual) new Notice(`插件已是最新（v${currentVersion}）`);
        return;
      }
      if (manual) {
        const ok = await confirmAsync(
          this.app,
          `发现插件新版本 v${remoteVersion}（当前 v${currentVersion}）。\n将下载并覆盖当前插件文件，之后需要重新加载 Obsidian 插件或重启。继续？`,
        );
        if (!ok) return;
        await this.installPluginUpdate(remoteManifest.text, remoteVersion);
      } else {
        const notice = new Notice(
          `插件有新版本 v${remoteVersion}（当前 v${currentVersion}）。点击安装更新`,
          12000,
        );
        notice.noticeEl.style.cursor = "pointer";
        notice.noticeEl.addEventListener("click", () => {
          notice.hide();
          void this.installPluginUpdate(remoteManifest.text, remoteVersion);
        });
      }
    } catch (e) {
      if (manual) errorNotice(String((e as Error).message ?? e));
      else console.warn("[snark-blog-cms] 检查插件更新失败", e);
    }
  }

  private async installPluginUpdate(
    remoteManifestText: string,
    remoteVersion: string,
  ): Promise<void> {
    const configDir = this.app.vault.configDir || ".obsidian";
    const dir =
      this.manifest.dir && this.manifest.dir.startsWith(`${configDir}/`)
        ? this.manifest.dir
        : `${configDir}/plugins/${this.manifest.id}`;
    try {
      const files = ["main.js", "styles.css"];
      const contents: Record<string, string> = { "manifest.json": remoteManifestText };
      for (const file of files) {
        const remote = await this.client.getContent(`obsidian-plugin/dist/${file}`);
        if (!remote) throw new Error(`远端缺少 obsidian-plugin/dist/${file}`);
        contents[file] = remote.text;
      }
      const base = dir.replace(/^\/+|\/+$/g, "");
      for (const [file, text] of Object.entries(contents)) {
        await this.app.vault.adapter.write(`${base}/${file}`, text);
      }
      new Notice(`插件已更新到 v${remoteVersion}，请重新加载 Obsidian 插件或重启后生效。`, 12000);
    } catch (e) {
      errorNotice(`更新插件失败：${String((e as Error).message ?? e)}`);
    }
  }
}
