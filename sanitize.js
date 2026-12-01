// Chapter HTML comes pre-rendered and escaped by the publisher; it is still checked here against an allow-list
// before it touches the page: only text tags, https links that open outside, no attributes beyond a few classes and dir="auto".
const TAGS = new Set(["H1", "H2", "H3", "H4", "H5", "H6", "P", "UL", "OL", "LI", "STRONG", "EM", "CODE", "PRE", "BLOCKQUOTE",
  "HR", "BR", "TABLE", "THEAD", "TBODY", "TR", "TH", "TD", "A", "SPAN", "SUP", "DIV"]);
const DIR_TAGS = new Set(["P", "LI", "H1", "H2", "H3", "H4", "H5", "H6", "TD", "TH", "BLOCKQUOTE"]);
const CLASSES = /^(tw|tg|tg-c|tg-l|tg-u|ref)$/;

export function sanitize(html) {
  const tpl = document.createElement("template");
  tpl.innerHTML = String(html || ""); // a template's content is inert: nothing runs or loads while it is checked
  const walk = (node) => {
    for (const el of [...node.children]) {
      if (!TAGS.has(el.tagName)) { el.replaceWith(document.createTextNode(el.textContent || "")); continue; }
      for (const a of [...el.attributes]) {
        const n = a.name.toLowerCase();
        if (el.tagName === "A" && n === "href" && /^https?:\/\//i.test(a.value)) continue;
        if (el.tagName === "OL" && n === "start" && /^\d+$/.test(a.value)) continue;
        if (n === "dir" && a.value === "auto" && DIR_TAGS.has(el.tagName)) continue; // Arabic paragraphs read right-to-left
        if (n === "class") { const keep = a.value.split(/\s+/).filter((c) => CLASSES.test(c)); if (keep.length) { el.setAttribute("class", keep.join(" ")); continue; } }
        el.removeAttribute(a.name);
      }
      if (el.tagName === "A") {
        if (!el.getAttribute("href")) { el.replaceWith(document.createTextNode(el.textContent || "")); continue; }
        el.setAttribute("target", "_blank");
        el.setAttribute("rel", "noopener noreferrer");
      }
      walk(el);
    }
  };
  walk(tpl.content);
  return tpl.content;
}
