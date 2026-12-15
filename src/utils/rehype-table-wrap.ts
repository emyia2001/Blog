// Rehype plugin: wrap Markdown tables in a horizontal scroll container.
//
// 长表格（尤其是 6~8 列的基准表）在窄屏会宽于正文；直接让 <table> 横向溢出，
// 浏览器会把整页撑出横向滚动条。包一层 .table-wrap 后，滚动只发生在表格内部，
// 页面其余内容保持原来的宽度计算。
import { visit } from "unist-util-visit";
import type { Element, Root } from "hast";

interface Target {
  node: Element;
  parent: Element;
  index: number;
}

export function rehypeTableWrap() {
  return (tree: Root) => {
    const targets: Target[] = [];

    visit(tree, "element", (node, index, parent) => {
      if (node.tagName !== "table" || !parent || typeof index !== "number") return;
      // 防止重复处理（例如插件被调用两次）时再套一层
      if (parent.type === "element") {
        const parentClass = (parent as Element).properties?.className;
        if (Array.isArray(parentClass) && parentClass.includes("table-wrap")) return;
      }
      targets.push({ node: node as Element, parent: parent as Element, index });
    });

    for (const { node, parent, index } of targets) {
      const wrapper: Element = {
        type: "element",
        tagName: "div",
        properties: { className: ["table-wrap"] },
        children: [node],
      };
      parent.children[index] = wrapper;
    }
  };
}
