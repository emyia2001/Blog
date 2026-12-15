import { ItemView, MarkdownView, Notice, TFile, WorkspaceLeaf } from "obsidian";
import {
  MOMENT_TYPES,
  MomentType,
  momentDisplayName,
  momentTypeLabel,
  readNoteProps,
  stripFrontmatter,
} from "./frontmatter";
import { PublishContext, PublishForm, PublishOutcome, cleanupNoteImages, publishNote } from "./publish";
import {
  LONG_BODY_LIMIT,
  SLUG_RE,
  bodyLength,
  chroniclePath,
  chronicleWebPath,
  firstParagraph,
  kindFromVaultPath,
  momentAnchor,
  momentWebPath,
  slugFromTitle,
  splitLeadingH1,
  successNotice,
  todayISO,
} from "./utils";
import { confirmAsync } from "./modals/ConfirmModal";
import type SnarkBlogCmsPlugin from "./main";

export const VIEW_TYPE_SNARK_BLOG = "snark-blog-publish";

/** 右侧栏常驻发布面板：目标跟随当前笔记，可折叠收纳（由 Obsidian 记住开关状态） */
export class PublishView extends ItemView {
  private plugin: SnarkBlogCmsPlugin;
  private form: PublishForm | null = null;
  private targetFile: TFile | null = null;

  private statusEl!: HTMLElement;
  private linkRow!: HTMLElement;
  private publishBtn!: HTMLButtonElement;
  private slugInput!: HTMLInputElement;
  private excerptArea!: HTMLTextAreaElement;

  private targetEl: HTMLElement | null = null;
  private titleField: HTMLDivElement | null = null;
  private titleLabelEl: HTMLElement | null = null;
  private titleSlotMain: HTMLElement | null = null;
  private titleSlotMore: HTMLElement | null = null;

  /** 动态模式的只读时间线卡片 */
  private momentCardEl: HTMLElement | null = null;
  private momentDateEl: HTMLElement | null = null;
  private momentTagsEl: HTMLElement | null = null;
  private momentTitleEl: HTMLElement | null = null;
  private momentBodyEl: HTMLElement | null = null;
  private momentMetaEl: HTMLElement | null = null;

  private postsFields: HTMLElement[] = [];
  private momentFields: HTMLElement[] = [];

  private previewTimer: number | null = null;
  private previewSeq = 0;
  /** 最近一次预览读到的正文长度（长文 + lock 的快速校验用） */
  private bodyLen = 0;

  constructor(leaf: WorkspaceLeaf, plugin: SnarkBlogCmsPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return VIEW_TYPE_SNARK_BLOG;
  }

  getDisplayText(): string {
    return `${this.plugin.manifest.name} · 发布`;
  }

  getIcon(): string {
    return "send";
  }

  async onOpen(): Promise<void> {
    // 跟随当前笔记：切换笔记时重置表单
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", () => this.renderTarget()),
    );
    // 动态卡片跟随正文/属性变化（编辑器里改字即刷新预览）
    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        if (file === this.targetFile) this.schedulePreview();
      }),
    );
    this.registerEvent(
      this.app.metadataCache.on("changed", (file) => {
        if (file === this.targetFile) this.schedulePreview();
      }),
    );
    this.renderTarget();
  }

  private ctx(): PublishContext {
    return this.plugin.ctx();
  }

  /** 设置发布目标（切换笔记时重建表单；同一篇则保留正在编辑的表单） */
  setTarget(file: TFile | null): void {
    if (file === this.targetFile && this.form) return;
    this.targetFile = file;
    this.renderAll();
  }

  private renderTarget(): void {
    const active = this.app.workspace.getActiveViewOfType(MarkdownView)?.file ?? null;
    // 面板自身获得焦点时（active 为 null）保持原目标，避免表单被重建吞掉用户的选择
    this.setTarget(active ?? this.targetFile);
  }

  private renderAll(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("snark-blog-panel");

    // 每次重建都重置字段引用（否则反复切换笔记会累积指向旧 DOM 的数组）
    this.postsFields = [];
    this.momentFields = [];
    this.targetEl = null;
    this.titleField = null;
    this.titleLabelEl = null;
    this.titleSlotMain = null;
    this.titleSlotMore = null;
    this.momentCardEl = null;
    this.momentDateEl = null;
    this.momentTagsEl = null;
    this.momentTitleEl = null;
    this.momentBodyEl = null;
    this.momentMetaEl = null;
    this.bodyLen = 0;

    // 一键开始写动态：自动建当月目录与笔记，打开并聚焦正文，不需要手动建文件夹
    const newMomentBtn = contentEl.createEl("button", {
      text: "新建动态",
      cls: "snark-cms-new-moment",
    });
    newMomentBtn.addEventListener("click", () => void this.plugin.createMoment());

    if (!this.targetFile) {
      contentEl.createEl("p", { text: "先打开一篇笔记再发布" });
      return;
    }

    const props = readNoteProps(this.app.metadataCache.getFileCache(this.targetFile)?.frontmatter);
    // 集合自动选择：frontmatter 带 type → 动态；否则按文件位置推断（文章/ → 文章，动态/ 或旧 纪事/ → 动态）；
    // 都不命中（如根目录散笔记）默认文章。段按钮仍可手动切换。
    const pathKind = kindFromVaultPath(this.targetFile.path, this.plugin.settings.syncFolder);
    const kind = props.type ? "moments" : (pathKind ?? "posts");
    this.form = {
      kind,
      // 标题：动态默认无标题（不自动填充文件名）；仅保留已有 frontmatter title
      title: props.title ?? (kind === "moments" ? "" : this.targetFile.basename),
      date: props.date ?? todayISO(),
      excerpt: props.excerpt ?? "",
      slug: props.slug ?? "",
      type: props.type ?? "event",
      draft: props.draft ?? false,
      tags: props.tags,
      heroImage: props.heroImage ?? "",
      featured: props.featured ?? false,
      dropCap: props.dropCap !== false,
      bgmSrc: props.bgmSrc ?? "",
      bgmTitle: props.bgmTitle ?? "",
      lockQuestion: props.lockQuestion ?? "",
      lockAnswer: props.lockAnswer ?? "",
      graphName: props.graphName ?? "",
      graphAvatar: props.graphAvatar ?? "",
      graphEnabled: props.graphEnabled !== false,
      graphLinks: props.graphLinks,
    };

    // 目标提示：仅文章显示（动态由下方卡片承担身份信息）
    this.targetEl = contentEl.createDiv({
      cls: "snark-cms-target",
      text: `发布目标：《${props.title ?? this.targetFile.basename}》`,
    });

    // 集合切换（文章 / 动态）
    const seg = contentEl.createDiv({ cls: "snark-cms-field" });
    const segWrap = seg.createDiv({ cls: "snark-cms-segment" });
    const btnPosts = segWrap.createEl("button", { text: "文章" });
    const btnMoments = segWrap.createEl("button", { text: "动态" });
    const paintSeg = () => {
      btnPosts.toggleClass("mod-cta", this.form!.kind === "posts");
      btnMoments.toggleClass("mod-cta", this.form!.kind === "moments");
    };
    btnPosts.addEventListener("click", () => {
      this.form!.kind = "posts";
      paintSeg();
      this.refreshKindFields();
    });
    btnMoments.addEventListener("click", () => {
      this.form!.kind = "moments";
      paintSeg();
      this.refreshKindFields();
    });
    paintSeg();

    // 动态模式：仿站点动态流的时间线卡片（只读，随正文/属性刷新）
    this.momentCardEl = contentEl.createDiv({ cls: "snark-cms-moment-card" });
    const momentHead = this.momentCardEl.createDiv({ cls: "snark-cms-moment-head" });
    momentHead.createSpan({ cls: "snark-cms-moment-dot" });
    this.momentDateEl = momentHead.createSpan({ cls: "snark-cms-moment-date" });
    this.momentTagsEl = momentHead.createSpan({ cls: "snark-cms-moment-tags" });
    this.momentTitleEl = this.momentCardEl.createDiv({ cls: "snark-cms-moment-title" });
    this.momentBodyEl = this.momentCardEl.createDiv({ cls: "snark-cms-moment-body" });
    this.momentMetaEl = this.momentCardEl.createDiv({ cls: "snark-cms-moment-meta" });

    // 标题：单实例字段——文章在主区，动态移进「全部属性」（可选）
    this.titleSlotMain = contentEl.createDiv({ cls: "snark-cms-title-slot" });
    this.titleField = this.textField(this.titleSlotMain, "标题", this.form.title, (v) => {
      this.form!.title = v;
      this.schedulePreview();
    });
    this.titleLabelEl = this.titleField.querySelector("label");

    this.textField(contentEl, "日期", this.form.date, (v) => {
      this.form!.date = v;
      this.schedulePreview();
    }, "date");

    const slugField = this.textField(
      contentEl,
      "slug（英文短名，决定 /blog/<slug>）",
      this.form.slug,
      (v) => (this.form!.slug = v),
    );
    this.slugInput = slugField.querySelector("input") as HTMLInputElement;
    const slugActions = slugField.createDiv({ cls: "snark-cms-slug-actions" });
    const slugGenBtn = slugActions.createEl("button", { text: "由标题生成" });
    const slugCheckBtn = slugActions.createEl("button", { text: "检查占用" });
    const slugStatus = slugActions.createSpan({ cls: "snark-cms-slug-status" });
    slugGenBtn.addEventListener("click", () => {
      const slug = slugFromTitle(this.form!.title);
      if (!slug) {
        new Notice("标题里没有可转成英文 slug 的字符，请手动填写");
        return;
      }
      this.form!.slug = slug;
      this.slugInput.value = slug;
      slugStatus.setText("");
    });
    slugCheckBtn.addEventListener("click", () => {
      const slug = this.form!.slug.trim();
      if (!slug) {
        slugStatus.setText("先填 slug");
        return;
      }
      if (!SLUG_RE.test(slug)) {
        slugStatus.setText("只能用小写英文、数字和连字符");
        return;
      }
      const file = this.targetFile;
      if (!file) return;
      const currentPath = readNoteProps(this.app.metadataCache.getFileCache(file)?.frontmatter).blogPath;
      const path = `${this.plugin.settings.postsDir}/${slug}.mdx`;
      slugStatus.setText("检查中…");
      void this.ctx()
        .client.getSha(path)
        .then((sha) => {
          if (this.form?.slug.trim() !== slug) return;
          if (!sha) slugStatus.setText("可用");
          else if (currentPath === path) slugStatus.setText("当前笔记已发布在此路径");
          else slugStatus.setText("已被其他文章占用");
        })
        .catch((e) => slugStatus.setText(`检查失败：${String((e as Error).message ?? e)}`));
    });
    this.slugInput.addEventListener("input", () => slugStatus.setText(""));
    this.postsFields.push(slugField);

    const excerptField = contentEl.createDiv({ cls: "snark-cms-field" });
    excerptField.createEl("label", { text: "摘要 excerpt" });
    this.excerptArea = excerptField.createEl("textarea", { text: this.form.excerpt });
    this.excerptArea.addEventListener("input", () => (this.form!.excerpt = this.excerptArea.value));
    this.postsFields.push(excerptField);

    // 标签：两集合共用、主区可见（动态的自由标签展示在卡片/feed 右上角）
    this.textField(contentEl, "标签（逗号分隔）", this.form.tags.join(", "), (v) => {
      this.form!.tags = v.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
      this.schedulePreview();
    });

    const draftField = contentEl.createDiv({ cls: "snark-cms-field" });
    const draftLabel = draftField.createEl("label");
    const draftToggle = draftLabel.createEl("input", { type: "checkbox" });
    draftToggle.checked = this.form.draft;
    draftToggle.addEventListener("change", () => (this.form!.draft = draftToggle.checked));
    draftLabel.createSpan({ text: " 草稿（保存到仓库但不出现在站点）" });

    // 全部属性（可折叠区；有值时默认展开）
    const hasSecondary =
      !!this.form.heroImage ||
      !!this.form.bgmSrc ||
      !!this.form.bgmTitle ||
      !!this.form.lockQuestion ||
      !!this.form.lockAnswer ||
      !!this.form.graphName ||
      !!this.form.graphAvatar ||
      !this.form.graphEnabled ||
      this.form.graphLinks.length > 0 ||
      (this.form.kind === "posts"
        ? this.form.featured || !this.form.dropCap
        : !!this.form.title.trim());
    const details = contentEl.createEl("details", { cls: "snark-cms-more" });
    details.createEl("summary", { text: "全部属性" });
    const grid = details.createDiv({ cls: "snark-cms-more-body" });

    // 动态的可选标题槽位（标题字段会按集合在两个槽位之间移动）
    this.titleSlotMore = grid.createDiv({ cls: "snark-cms-title-slot" });

    // 类型：内部行为（图谱/归档/搜索用，feed 不展示）——收进「全部属性」
    const typeField = grid.createDiv({ cls: "snark-cms-field" });
    typeField.createEl("label", { text: "类型（日记不进图谱 / 归档 / 搜索）" });
    const typeSelect = typeField.createEl("select");
    for (const t of MOMENT_TYPES) {
      const opt = typeSelect.createEl("option", { text: t.label });
      opt.value = t.value;
    }
    typeSelect.value = this.form.type;
    typeSelect.addEventListener("change", () => {
      this.form!.type = typeSelect.value as MomentType;
      this.schedulePreview();
    });
    this.momentFields.push(typeField);

    this.textField(grid, "封面图 URL（分享卡与图谱头像用）", this.form.heroImage, (v) => (this.form!.heroImage = v));
    this.textField(grid, "BGM 链接", this.form.bgmSrc, (v) => {
      this.form!.bgmSrc = v;
      this.schedulePreview();
    });
    this.textField(grid, "BGM 名称", this.form.bgmTitle, (v) => (this.form!.bgmTitle = v));
    this.momentFields.push(
      this.textField(grid, "lock 谜面（公开显示）", this.form.lockQuestion, (v) => {
        this.form!.lockQuestion = v;
        this.schedulePreview();
      }),
      this.textField(grid, "lock 答案（即密码，须长且唯一）", this.form.lockAnswer, (v) => {
        this.form!.lockAnswer = v;
        this.schedulePreview();
      }),
    );
    this.textField(grid, "图谱节点名", this.form.graphName, (v) => (this.form!.graphName = v));
    this.textField(grid, "图谱头像 URL", this.form.graphAvatar, (v) => (this.form!.graphAvatar = v));
    this.textField(grid, "图谱关联（文章 slug，逗号分隔）", this.form.graphLinks.join(", "), (v) => {
      this.form!.graphLinks = v.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    });

    const toggles = grid.createDiv({ cls: "snark-cms-field snark-cms-toggles" });
    const featuredCheck = this.check(toggles, "置顶 featured", this.form.featured, (v) => (this.form!.featured = v));
    const dropCapCheck = this.check(toggles, "首字下沉", this.form.dropCap, (v) => (this.form!.dropCap = v));
    this.postsFields.push(featuredCheck, dropCapCheck);
    this.check(toggles, "进图谱", this.form.graphEnabled, (v) => (this.form!.graphEnabled = v));

    if (hasSecondary) details.open = true;

    this.statusEl = contentEl.createDiv({ cls: "snark-cms-status" });
    this.linkRow = contentEl.createDiv({ cls: "snark-cms-links" });
    this.linkRow.hide();

    const actions = contentEl.createDiv({ cls: "snark-cms-modal-actions" });
    this.publishBtn = actions.createEl("button", { text: "发布", cls: "mod-cta" });
    this.publishBtn.addEventListener("click", () => void this.doPublish());
    // 单篇清理：删掉本篇曾上传、但本地与远端正文都不再引用的 R2 图片
    const cleanupBtn = actions.createEl("button", { text: "清理未引用图片" });
    cleanupBtn.title = "删除本篇曾上传到 R2、但现在正文（本地与远端）都不再引用的图片（依据 blog-images 属性）";
    cleanupBtn.addEventListener("click", () => void this.doCleanupNote(cleanupBtn));

    this.refreshKindFields();

    // 文章：标题缺失或仍是文件名时取正文开头 H1；摘要为空时预填正文首段
    if (this.form.kind === "posts") {
      const form = this.form;
      const file = this.targetFile;
      void this.app.vault.read(file).then((text) => {
        if (this.form !== form) return;
        const body = stripFrontmatter(text);
        if (form.kind === "posts") {
          const h1 = splitLeadingH1(body);
          const currentTitle = form.title.trim();
          if (h1 && (!currentTitle || currentTitle === file.basename)) {
            form.title = h1.title;
            const titleInput = this.titleField?.querySelector("input") as HTMLInputElement | null;
            if (titleInput) titleInput.value = h1.title;
            this.targetEl?.setText(`发布目标：《${h1.title}》`);
          }
          if (!this.excerptArea.value.trim()) {
            this.excerptArea.value = firstParagraph(body);
            form.excerpt = this.excerptArea.value;
          }
        }
      });
    }
  }

  private textField(
    parent: HTMLElement,
    label: string,
    value: string,
    onChange: (v: string) => void,
    type = "text",
  ): HTMLDivElement {
    const field = parent.createDiv({ cls: "snark-cms-field" });
    field.createEl("label", { text: label });
    const input = field.createEl("input", { type, value });
    input.addEventListener("input", () => onChange(input.value));
    return field;
  }

  private check(parent: HTMLElement, label: string, value: boolean, onChange: (v: boolean) => void): HTMLLabelElement {
    const l = parent.createEl("label", { cls: "snark-cms-check" });
    const input = l.createEl("input", { type: "checkbox" });
    input.checked = value;
    input.addEventListener("change", () => onChange(input.checked));
    l.createSpan({ text: ` ${label}` });
    return l;
  }

  private refreshKindFields(): void {
    const posts = this.form?.kind === "posts";
    for (const el of this.postsFields) el.toggle(posts);
    for (const el of this.momentFields) el.toggle(!posts);
    this.targetEl?.toggle(posts);
    if (this.titleField) {
      const slot = posts ? this.titleSlotMain : this.titleSlotMore;
      if (slot && this.titleField.parentElement !== slot) slot.appendChild(this.titleField);
      this.titleLabelEl?.setText(posts ? "标题" : "标题（可选，动态流展示）");
    }
    this.momentCardEl?.toggle(!posts);
    this.publishBtn?.setText(posts ? "发布文章" : "发布动态");
    void this.refreshMomentPreview();
  }

  /** 动态卡片刷新（编辑器里改正文/面板里改字段都会触发） */
  private schedulePreview(): void {
    if (this.form?.kind !== "moments") return;
    if (this.previewTimer !== null) window.clearTimeout(this.previewTimer);
    this.previewTimer = window.setTimeout(() => {
      this.previewTimer = null;
      void this.refreshMomentPreview();
    }, 250);
  }

  private async refreshMomentPreview(): Promise<void> {
    const file = this.targetFile;
    const form = this.form;
    if (!file || !form || !this.momentCardEl) return;
    const seq = ++this.previewSeq;
    let text = "";
    try {
      text = await this.app.vault.read(file);
    } catch {
      return;
    }
    if (seq !== this.previewSeq || file !== this.targetFile || form !== this.form) return;

    const body = stripFrontmatter(text);
    const len = bodyLength(body);
    this.bodyLen = len;
    const long = len > LONG_BODY_LIMIT;
    const lock = !!form.lockQuestion.trim() && !!form.lockAnswer.trim();
    const hasBgm = !!form.bgmSrc.trim();

    const props = readNoteProps(this.app.metadataCache.getFileCache(file)?.frontmatter);
    const predicted = `${form.type === "diary" ? "diary" : "moment"}-${form.date}`;
    const anchor = props.blogPath ? momentAnchor(props.blogPath) : predicted;

    this.momentDateEl?.setText(`${form.date || "未标日期"} · ${momentTypeLabel(form.type)}`);
    const tagText = form.tags
      .map((t) => (t.startsWith("#") ? t : `#${t}`))
      .join("  ");
    this.momentTagsEl?.setText(tagText);
    this.momentTagsEl?.toggle(!!tagText);

    const title = form.title.trim();
    this.momentTitleEl?.setText(title);
    this.momentTitleEl?.toggle(!!title);

    this.momentBodyEl?.setText(firstParagraph(body, 110) || "（正文为空）");

    const parts = [`${len} 字`, long ? "长文 · 入口卡 + 详情页" : "短动态"];
    if (lock) parts.push("加密");
    if (hasBgm) parts.push("BGM");
    let meta = parts.join(" · ");
    let warn = false;
    if (long && lock) {
      meta = `${len} 字 · 长文 + lock：详情页会明文公开，无法发布`;
      warn = true;
    } else if (long && !title) {
      meta += "（入口卡只有引文）";
    }
    this.momentMetaEl?.setText(meta);
    this.momentMetaEl?.toggleClass("is-warn", warn);
    this.momentMetaEl?.toggleClass("is-long", long && !warn);
    if (this.momentMetaEl) {
      const tip: string[] = [];
      if (long) tip.push(`详情页 ${chroniclePath(anchor)}`);
      if (lock) tip.push("站点详情页暂不支持 lock，正文可能被直接读取");
      this.momentMetaEl.title = tip.join("；");
    }
  }

  private setStatus(msg: string, isError = false): void {
    this.statusEl.setText(msg);
    this.statusEl.toggleClass("is-error", isError);
  }

  private validate(): string[] {
    const form = this.form!;
    const issues: string[] = [];
    if (form.kind === "posts") {
      if (!form.title.trim()) issues.push("缺少标题");
      if (!form.slug) issues.push("缺少 slug");
      else if (!SLUG_RE.test(form.slug)) issues.push("slug 只能用英文小写、数字和连字符");
      if (!form.excerpt.trim()) issues.push("缺少摘要");
    } else {
      const lock = !!form.lockQuestion.trim() && !!form.lockAnswer.trim();
      if (lock && this.bodyLen > LONG_BODY_LIMIT) {
        issues.push(
          `长文 + lock：正文 ${this.bodyLen} 字，详情页会明文公开，请缩短正文或移除 lock`,
        );
      }
    }
    if (!form.date.trim()) issues.push("缺少日期");
    return issues;
  }

  private async doCleanupNote(btn: HTMLButtonElement): Promise<void> {
    if (!this.targetFile) {
      this.setStatus("先打开一篇要清理的笔记", true);
      return;
    }
    btn.disabled = true;
    this.setStatus("正在比对本文图片引用…");
    try {
      const msg = await cleanupNoteImages(this.ctx(), this.targetFile, (m) =>
        confirmAsync(this.app, m),
      );
      this.setStatus(msg);
      successNotice(msg);
    } catch (e) {
      const msg = String((e as Error).message ?? e);
      this.setStatus(msg, true);
      new Notice(msg, 10000);
    } finally {
      btn.disabled = false;
    }
  }

  private async doPublish(): Promise<void> {
    if (!this.form || !this.targetFile) return;
    const issues = this.validate();
    if (issues.length) {
      this.setStatus(issues.join("；"), true);
      return;
    }
    this.publishBtn.disabled = true;
    this.linkRow.empty();
    this.linkRow.hide();
    this.setStatus("提交中…");
    // 快照发布时的选择：提交期间用户仍可能切集合/改字段，结果链接以提交时为准
    const published = { ...this.form };
    try {
      const outcome: PublishOutcome = await publishNote(this.ctx(), this.targetFile, this.form, (msg) =>
        confirmAsync(this.app, msg),
      );
      for (const w of outcome.warnings) new Notice(w, 8000);
      const warnNote = outcome.warnings.length ? `，${outcome.warnings.length} 条正文警告见通知` : "";
      const isMoment = published.kind === "moments";
      const long = isMoment && !!outcome.long;
      const name = published.title.trim() || (isMoment ? momentDisplayName(published) : published.date);
      this.setStatus(
        `${outcome.created ? "已新建" : "已更新"}，Actions 构建中${long ? " · 长文（入口卡 + 详情页）" : ""}${warnNote}`,
        false,
      );
      successNotice(`《${name}》已提交 GitHub`);
      this.linkRow.empty();
      this.linkRow.show();
      const actions = this.linkRow;
      if (published.kind === "posts") {
        actions.createEl("button", { text: "线上页面" }).addEventListener("click", () => {
          window.open(`${this.ctx().settings.siteUrl}/blog/${published.slug}/`, "_blank");
        });
      } else {
        actions.createEl("button", { text: "动态条目" }).addEventListener("click", () => {
          window.open(`${this.ctx().settings.siteUrl}${momentWebPath(outcome.path)}`, "_blank");
        });
        if (long) {
          actions.createEl("button", { text: "详情页" }).addEventListener("click", () => {
            window.open(`${this.ctx().settings.siteUrl}${chronicleWebPath(outcome.path)}`, "_blank");
          });
        }
      }
      actions
        .createEl("button", { text: outcome.commitUrl ? "本次提交" : "Actions" })
        .addEventListener("click", () =>
          window.open(
            outcome.commitUrl ?? `https://github.com/${this.ctx().settings.owner}/${this.ctx().settings.repo}/actions`,
            "_blank",
          ),
        );
      if (published.slug) this.slugInput.value = published.slug;
      void this.refreshMomentPreview();
    } catch (e) {
      this.setStatus(String((e as Error).message ?? e), true);
    } finally {
      this.publishBtn.disabled = false;
    }
  }

  async onClose(): Promise<void> {
    if (this.previewTimer !== null) window.clearTimeout(this.previewTimer);
    this.contentEl.empty();
  }
}
