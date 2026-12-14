import { parse, type DefaultTreeAdapterMap } from "parse5";
type ElementNode = DefaultTreeAdapterMap["element"];

// Use source offsets so unrelated scripts, comments and whitespace survive a save.
export function editSource(html: string, target: HTMLElement) {
  const tree = parse(html, { sourceCodeLocationInfo: true });
  const elements = (n: DefaultTreeAdapterMap["parentNode"]) =>
    n.childNodes.filter((c): c is ElementNode => "tagName" in c);
  const root = elements(tree).find((e) => e.tagName === "html")!;
  let node = elements(root).find((e) => e.tagName === "body")!;
  const path: Element[] = [];
  for (
    let el: Element | null = target;
    el && el !== target.ownerDocument.body;
    el = el.parentElement
  )
    path.unshift(el);
  for (const el of path) {
    const index = Array.from(el.parentElement!.children).indexOf(el);
    node = elements(node)[index];
    if (
      !node ||
      node.tagName !== el.localName ||
      (node.attrs.find((a) => a.name === "id")?.value ?? "") !== el.id
    )
      return;
  }
  const loc = node.sourceCodeLocation;
  if (!path.length || !loc?.startTag) return;
  const texts = Array.from(target.childNodes).filter(
    (n): n is Text => n.nodeType === 3 && !!n.textContent?.trim(),
  );
  const raw = node.childNodes.filter(
    (n) => "value" in n && n.nodeName === "#text" && n.value.trim(),
  );
  const first = raw[0];
  // A script may have inserted a sibling at the same position in the preview.
  if (
    raw.length !== texts.length ||
    raw.some((n, i) => !("value" in n) || n.value !== texts[i].data)
  )
    return;
  const text =
    texts.length === 1 &&
    raw.length === 1 &&
    first &&
    "value" in first &&
    first.value === texts[0].data
      ? texts[0]
      : undefined;
  const initial = text?.data;
  const original = target.getAttribute("style");
  const restore = () => {
    if (original === null) target.removeAttribute("style");
    else target.setAttribute("style", original);
    if (text && initial !== undefined) text.data = initial;
  };
  const encode = (s: string) =>
    s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  function render() {
    let result = html;
    const span = first?.sourceCodeLocation;
    if (text && span && initial !== text.data) {
      const value = initial!.replace(/\S[\s\S]*\S|\S/, () => text.data);
      result =
        result.slice(0, span.startOffset) +
        encode(value) +
        result.slice(span.endOffset);
    }
    const style = target.getAttribute("style");
    if (style !== original && style !== null) {
      const attr = loc!.attrs?.style;
      const at = loc!.startTag!.startOffset + 1 + node.tagName.length;
      const replacement =
        'style="' + encode(style).replaceAll('"', "&quot;") + '"';
      result =
        result.slice(0, attr?.startOffset ?? at) +
        (attr ? "" : " ") +
        replacement +
        result.slice(attr?.endOffset ?? at);
    }
    return result;
  }
  return { text, restore, render };
}
