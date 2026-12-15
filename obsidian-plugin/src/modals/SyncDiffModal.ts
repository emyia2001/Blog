import { App, Modal } from "obsidian";
import { parseFrontmatter, readNoteProps, remoteToNoteProperties } from "../frontmatter";
import { PublishContext, formFromNote, publishNote } from "../publish";
import { SyncEntry, pullIntoVault } from "../sync";
import { errorNotice, successNotice } from "../utils";
import { confirmAsync } from "./ConfirmModal";

function splitLines(body: string): string[] {
  const text = body.replace(/\r\n/g, "\n").replace(/^\n+/, "").replace(/\n+$/, "");
  return text ? text.split("\n") : [];
}

/** 行级 LCS 对比：标记两边各自没有被匹配上的行 */
function diffLines(a: string[], b: string[]): { aChanged: boolean[]; bChanged: boolean[] } {
  const n = a.length;
  const m = b.length;
  const dp: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const aChanged = new Array<boolean>(n).fill(true);
  const bChanged = new Array<boolean>(m).fill(true);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      aChanged[i] = false;
      bChanged[j] = false;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  return { aChanged, bChanged };
}

/** 同步冲突对比：并排本地笔记 / 远端仓库，并给出两种解决方式 */
export class SyncDiffModal extends Modal {
  private localText = "";
  private remoteText = "";

  constructor(
    app: App,
    private ctx: PublishContext,
    private entry: SyncEntry,
    private onResolved: () => void,
  ) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass("snark-cms-modal");
    this.modalEl.addClass("snark-sync-diff-modal");
    const { contentEl } = this;
    contentEl.createEl("h3", { text: "同步冲突对比" });
    const status = contentEl.createDiv({ cls: "snark-cms-status", text: "读取本地与远端内容…" });
    void this.load(status);
  }

  private async load(status: HTMLElement): Promise<void> {
    try {
      if (!this.entry.local) throw new Error("本地笔记不存在，无法对比");
      this.localText = await this.ctx.app.vault.read(this.entry.local);
      this.remoteText =
        this.entry.text || (await this.ctx.client.getContent(this.entry.path))?.text || "";
      if (!this.remoteText) throw new Error(`远端内容为空：${this.entry.path}`);
      this.render();
      status.remove();
    } catch (e) {
      status.setText(String((e as Error).message ?? e));
      status.addClass("is-error");
    }
  }

  private render(): void {
    const { contentEl } = this;
    const localParsed = parseFrontmatter(this.localText);
    const remoteParsed = parseFrontmatter(this.remoteText);
    const localProps = readNoteProps(localParsed.fm);
    const remoteProps = readNoteProps(remoteToNoteProperties(remoteParsed.fm));

    const meta = contentEl.createDiv({ cls: "snark-sync-diff-meta" });
    const metaHead = meta.createDiv({ cls: "snark-sync-diff-meta-row" });
    metaHead.createSpan({ cls: "snark-sync-diff-meta-label", text: "" });
    metaHead.createSpan({ text: "本地" });
    metaHead.createSpan({ text: "远端" });
    const metaRows: [string, string, string][] = [
      ["标题", localProps.title ?? "", remoteProps.title ?? ""],
      ["日期", localProps.date ?? "", remoteProps.date ?? ""],
      ["标签", localProps.tags.join("、"), remoteProps.tags.join("、")],
      ["slug", localProps.slug ?? "", remoteProps.slug ?? ""],
      ["摘要", localProps.excerpt ?? "", remoteProps.excerpt ?? ""],
      ["草稿", String(localProps.draft ?? false), String(remoteProps.draft ?? false)],
    ];
    for (const [label, localValue, remoteValue] of metaRows) {
      const row = meta.createDiv({
        cls: `snark-sync-diff-meta-row${localValue !== remoteValue ? " is-different" : ""}`,
      });
      row.createSpan({ cls: "snark-sync-diff-meta-label", text: label });
      row.createSpan({ text: localValue || "（空）" });
      row.createSpan({ text: remoteValue || "（空）" });
    }

    const localLines = splitLines(localParsed.body);
    const remoteLines = splitLines(remoteParsed.body);
    const { aChanged, bChanged } = diffLines(localLines, remoteLines);
    const cols = contentEl.createDiv({ cls: "snark-sync-diff-cols" });
    this.renderColumn(cols, "本地笔记", localLines, aChanged, "is-removed");
    this.renderColumn(cols, "远端仓库", remoteLines, bChanged, "is-added");

    contentEl.createDiv({
      cls: "snark-collection-hint",
      text: "正文对比中高亮行表示该侧有差异；H1 标题只存在本地笔记时会在发布时自动移除。",
    });
    const actions = contentEl.createDiv({ cls: "snark-cms-modal-actions" });
    const remoteBtn = actions.createEl("button", { text: "采用远端（覆盖本地）" });
    remoteBtn.addEventListener("click", () => void this.useRemote(remoteBtn));
    const localBtn = actions.createEl("button", { text: "用本地覆盖远端", cls: "mod-warning" });
    localBtn.addEventListener("click", () => void this.useLocal(localBtn));
  }

  private renderColumn(
    parent: HTMLElement,
    title: string,
    lines: string[],
    changed: boolean[],
    changedClass: string,
  ): void {
    const col = parent.createDiv({ cls: "snark-sync-diff-col" });
    col.createDiv({ cls: "snark-sync-diff-col-title", text: title });
    const wrap = col.createDiv({ cls: "snark-sync-diff-lines" });
    if (!lines.length) {
      const row = wrap.createDiv({ cls: "snark-sync-diff-line" });
      row.createSpan({ cls: "ln", text: "—" });
      row.createSpan({ text: "（空）" });
      return;
    }
    lines.forEach((line, i) => {
      const row = wrap.createDiv({
        cls: `snark-sync-diff-line${changed[i] ? ` ${changedClass}` : ""}`,
      });
      row.createSpan({ cls: "ln", text: String(i + 1) });
      row.createSpan({ text: line });
    });
  }

  private async useRemote(btn: HTMLButtonElement): Promise<void> {
    if (!this.entry.local) return;
    const ok = await confirmAsync(
      this.app,
      `采用远端内容覆盖本地笔记《${this.entry.title}》？本地未发布的修改会丢失。`,
    );
    if (!ok) return;
    btn.disabled = true;
    try {
      this.entry.local = await pullIntoVault(this.ctx, this.entry);
      successNotice(`已采用远端：${this.entry.path}`);
      this.close();
      this.onResolved();
    } catch (e) {
      errorNotice(String((e as Error).message ?? e));
      btn.disabled = false;
    }
  }

  private async useLocal(btn: HTMLButtonElement): Promise<void> {
    const file = this.entry.local;
    if (!file) return;
    const ok = await confirmAsync(
      this.app,
      `用本地笔记《${this.entry.title}》覆盖远端 ${this.entry.path}？\n这会提交 GitHub 并触发构建，远端现有版本会被替换。`,
    );
    if (!ok) return;
    btn.disabled = true;
    try {
      const form = formFromNote(this.ctx, file, this.entry.kind);
      const outcome = await publishNote(this.ctx, file, form, (msg) => {
        // 用户刚刚已经确认“本地覆盖远端”，发布时的远端变更确认不再重复弹窗
        if (/已被其他端修改|缺少上次同步/.test(msg)) return Promise.resolve(true);
        return confirmAsync(this.app, msg);
      });
      successNotice(`已用本地覆盖远端${outcome.commitUrl ? "（已提交 GitHub）" : ""}`);
      this.close();
      this.onResolved();
    } catch (e) {
      errorNotice(String((e as Error).message ?? e));
      btn.disabled = false;
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
