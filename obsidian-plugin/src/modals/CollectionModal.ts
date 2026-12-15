import { App, Modal, setIcon } from "obsidian";
import { PublishContext } from "../publish";
import { errorNotice, successNotice } from "../utils";
import { confirmAsync } from "./ConfirmModal";

type JsonItem = Record<string, unknown>;

interface CollectionCategory {
  id: string;
  label: string;
  en: string;
  items: JsonItem[];
  [key: string]: unknown;
}

const MUSIC_ID = "music";

function text(value: unknown): string {
  return value == null ? "" : String(value);
}

/** 拾集（collection.json）可视化管理：非音乐分类的增删改与排序 */
export class CollectionModal extends Modal {
  private categories: CollectionCategory[] = [];
  private activeId = "";
  private selectEl!: HTMLSelectElement;
  private rowsEl!: HTMLElement;
  private statusEl!: HTMLElement;
  private saveBtn!: HTMLButtonElement;

  constructor(app: App, private ctx: PublishContext) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("snark-cms-modal");
    this.modalEl.addClass("snark-collection-modal");
    const { contentEl } = this;
    contentEl.createEl("h3", { text: "拾集管理" });

    this.statusEl = contentEl.createDiv({ cls: "snark-cms-status", text: "加载中…" });
    const tools = contentEl.createDiv({ cls: "snark-collection-tools" });
    this.selectEl = tools.createEl("select");
    this.selectEl.addEventListener("change", () => {
      this.activeId = this.selectEl.value;
      this.renderRows();
    });
    const addBtn = tools.createEl("button", { text: "新增条目" });
    addBtn.addEventListener("click", () => {
      const cat = this.activeCategory();
      if (!cat) return;
      cat.items.push({ title: "", creator: "", year: new Date().getFullYear(), hue: 0, note: "" });
      this.renderRows();
    });
    contentEl.createDiv({
      cls: "snark-collection-hint",
      text: "音乐分类由 `npm run sync:music` 从网易云歌单生成，不在这里编辑。",
    });

    this.rowsEl = contentEl.createDiv({ cls: "snark-cms-scroll" });
    const actions = contentEl.createDiv({ cls: "snark-cms-modal-actions" });
    this.saveBtn = actions.createEl("button", { text: "保存", cls: "mod-cta" });
    this.saveBtn.addEventListener("click", () => void this.save());

    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const remote = await this.ctx.client.getContent(this.ctx.settings.collectionPath);
      if (!remote) throw new Error(`远端不存在 ${this.ctx.settings.collectionPath}`);
      let parsed: unknown;
      try {
        parsed = JSON.parse(remote.text);
      } catch {
        throw new Error("collection.json 不是合法 JSON");
      }
      if (!Array.isArray(parsed)) throw new Error("collection.json 顶层应为分类数组");
      this.categories = parsed
        .filter((cat): cat is Record<string, unknown> => !!cat && typeof cat === "object")
        .map((cat) => ({
          ...cat,
          id: text(cat.id),
          label: text(cat.label ?? cat.id),
          en: text(cat.en),
          items: Array.isArray(cat.items)
            ? cat.items.filter((it): it is JsonItem => !!it && typeof it === "object")
            : [],
        }));
      this.activeId = this.categories.find((c) => c.id !== MUSIC_ID)?.id ?? "";
      this.statusEl.hide();
      this.renderSelect();
      this.renderRows();
    } catch (e) {
      this.setStatus(String((e as Error).message ?? e), true);
    }
  }

  private renderSelect(): void {
    this.selectEl.empty();
    for (const cat of this.categories) {
      if (cat.id === MUSIC_ID) continue;
      const opt = this.selectEl.createEl("option", { text: cat.label });
      opt.value = cat.id;
    }
    if (this.activeId) this.selectEl.value = this.activeId;
  }

  private activeCategory(): CollectionCategory | undefined {
    return this.categories.find((c) => c.id === this.activeId);
  }

  private renderRows(): void {
    this.rowsEl.empty();
    const cat = this.activeCategory();
    if (!cat) {
      this.rowsEl.createEl("p", { text: "没有可编辑的分类" });
      return;
    }
    cat.items.forEach((item, i) => this.renderItem(cat, item, i));
  }

  private renderItem(cat: CollectionCategory, item: JsonItem, index: number): void {
    const row = this.rowsEl.createDiv({ cls: "snark-collection-row" });
    const head = row.createDiv({ cls: "snark-collection-row-head" });
    head.createSpan({ cls: "snark-collection-row-index", text: String(index + 1) });
    head.createSpan({ cls: "snark-collection-row-name", text: text(item.title) || "（未命名）" });

    const actions = head.createDiv({ cls: "snark-collection-row-actions" });
    this.moveButton(actions, "arrow-up", "上移", index > 0, () => {
      [cat.items[index - 1], cat.items[index]] = [cat.items[index], cat.items[index - 1]];
      this.renderRows();
    });
    this.moveButton(actions, "arrow-down", "下移", index < cat.items.length - 1, () => {
      [cat.items[index], cat.items[index + 1]] = [cat.items[index + 1], cat.items[index]];
      this.renderRows();
    });
    this.moveButton(actions, "trash-2", "删除条目", true, () => {
      cat.items.splice(index, 1);
      this.renderRows();
    });

    const grid = row.createDiv({ cls: "snark-collection-grid" });
    this.textField(grid, "标题", item.title, (v) => (item.title = v), true);
    this.textField(grid, "作者 / 导演", item.creator, (v) => (item.creator = v));
    this.numberField(grid, "年份", item.year, (v) => this.setNumber(item, "year", v));
    this.numberField(grid, "色相 hue（0–360）", item.hue, (v) => this.setNumber(item, "hue", v));
    this.textField(grid, "封面 URL", item.cover, (v) => (item.cover = v));
    this.textField(grid, "外链 URL", item.link, (v) => (item.link = v));
    this.textAreaField(grid, "短评 note", item.note, (v) => (item.note = v), true);

    const details = row.createEl("details", { cls: "snark-collection-details" });
    details.createEl("summary", { text: "更多字段（简介、评分、出版信息）" });
    const more = details.createDiv({ cls: "snark-collection-grid" });
    this.textAreaField(more, "简介 desc", item.desc, (v) => (item.desc = v), true);
    this.textField(more, "简介来源 URL", item.descSource, (v) => (item.descSource = v));
    this.numberField(more, "评分（0–10）", item.rating, (v) => this.setNumber(item, "rating", v));
    this.numberField(more, "评价人数", item.ratingCount, (v) => this.setNumber(item, "ratingCount", v));
    this.textField(more, "评分来源", item.ratingSource, (v) => (item.ratingSource = v));
    this.textField(more, "出版社 / 地区", item.press, (v) => (item.press = v));
    this.textField(more, "出版 / 上映时间", item.pubdate, (v) => (item.pubdate = v));
    this.textField(more, "页数 / 时长 / 集数", item.pages, (v) => (item.pages = v));
  }

  private moveButton(
    parent: HTMLElement,
    icon: string,
    title: string,
    enabled: boolean,
    onClick: () => void,
  ): void {
    const btn = parent.createEl("button", { cls: "clickable-icon" });
    setIcon(btn, icon);
    btn.title = title;
    btn.setAttribute("aria-label", title);
    btn.disabled = !enabled;
    btn.addEventListener("click", onClick);
  }

  private setNumber(item: JsonItem, key: string, raw: string): void {
    if (!raw.trim()) {
      delete item[key];
      return;
    }
    const n = Number(raw);
    if (Number.isFinite(n)) item[key] = n;
  }

  private textField(
    parent: HTMLElement,
    label: string,
    value: unknown,
    onChange: (v: string) => void,
    wide = false,
  ): void {
    const field = parent.createDiv({
      cls: `snark-collection-field${wide ? " snark-collection-field--wide" : ""}`,
    });
    field.createEl("label", { text: label });
    const input = field.createEl("input", { type: "text", value: text(value) });
    input.addEventListener("input", () => onChange(input.value));
  }

  private numberField(
    parent: HTMLElement,
    label: string,
    value: unknown,
    onChange: (v: string) => void,
  ): void {
    const field = parent.createDiv({ cls: "snark-collection-field" });
    field.createEl("label", { text: label });
    const input = field.createEl("input", { type: "text", value: text(value) });
    input.inputMode = "numeric";
    input.addEventListener("input", () => onChange(input.value));
  }

  private textAreaField(
    parent: HTMLElement,
    label: string,
    value: unknown,
    onChange: (v: string) => void,
    wide = false,
  ): void {
    const field = parent.createDiv({
      cls: `snark-collection-field${wide ? " snark-collection-field--wide" : ""}`,
    });
    field.createEl("label", { text: label });
    const area = field.createEl("textarea");
    area.value = text(value);
    area.rows = 2;
    area.addEventListener("input", () => onChange(area.value));
  }

  private setStatus(msg: string, isError = false): void {
    this.statusEl.setText(msg);
    this.statusEl.show();
    this.statusEl.toggleClass("is-error", isError);
  }

  private async save(): Promise<void> {
    const issues: string[] = [];
    for (const cat of this.categories) {
      if (cat.id === MUSIC_ID) continue;
      cat.items.forEach((item, i) => {
        const title = text(item.title).trim();
        const creator = text(item.creator).trim();
        const year = Number(item.year);
        const hue = Number(item.hue);
        const where = `${cat.label} 第 ${i + 1} 条`;
        if (!title) issues.push(`${where}缺少标题`);
        if (!creator) issues.push(`${where}缺少作者/导演`);
        if (!Number.isFinite(year)) issues.push(`${where}年份不是数字`);
        if (!Number.isFinite(hue)) issues.push(`${where}hue 不是数字`);
        item.title = title;
        item.creator = creator;
      });
    }
    if (issues.length) {
      this.setStatus(issues.slice(0, 4).join("；") + (issues.length > 4 ? "…" : ""), true);
      return;
    }
    this.saveBtn.disabled = true;
    this.setStatus("保存中…");
    try {
      const textOut = `${JSON.stringify(this.categories, null, 2)}\n`;
      await this.ctx.client.putFile(
        this.ctx.settings.collectionPath,
        textOut,
        "chore: 更新拾集（via Snark Blog CMS）",
        (msg) => confirmAsync(this.app, msg),
      );
      this.setStatus("已保存，构建后生效");
      successNotice("拾集已更新");
    } catch (e) {
      this.setStatus(String((e as Error).message ?? e), true);
      errorNotice(String((e as Error).message ?? e));
    } finally {
      this.saveBtn.disabled = false;
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
