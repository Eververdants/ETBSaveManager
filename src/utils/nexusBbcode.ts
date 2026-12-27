/**
 * Nexus mod descriptions arrive as BBCode with a few HTML leftovers mixed in
 * (`<br />`, `&gt;`) and the odd bit of Markdown (`**bold**`). This converts the
 * subset that actually shows up in the Escape the Backrooms library into safe
 * HTML: everything is escaped first, media/links are stashed behind placeholders
 * so their URLs are never re-processed, and only `http(s)` targets survive.
 */

const PLACEHOLDER = "\u0000";

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/gi, "&");
}

/** Only http(s) links and images are allowed through. */
function safeUrl(raw: string): string | null {
  const value = raw.trim().replace(/^["']|["']$/g, "");
  if (!value) return null;
  const withScheme = value.startsWith("//") ? `https:${value}` : value;
  if (!/^https?:\/\//i.test(withScheme)) return null;
  return escapeHtml(withScheme);
}

/** Nexus `[size=N]` is 1–6; map it onto relative typography steps. */
function sizeClass(raw: string): string {
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return "";
  if (n >= 5) return "bb-xl";
  if (n === 4) return "bb-lg";
  if (n <= 2) return "bb-sm";
  return "";
}

function colorStyle(raw: string): string {
  const value = raw.trim();
  return /^#[0-9a-f]{3,8}$/i.test(value) ? ` style="color:${value}"` : "";
}

export function renderNexusBbcode(raw: string): string {
  if (!raw.trim()) return "";

  const stash: string[] = [];
  const keep = (html: string) => `${PLACEHOLDER}${stash.push(html) - 1}${PLACEHOLDER}`;

  let text = decodeEntities(
    raw
      .replace(/\r\n/g, "\n")
      // Nexus authors put `<br />` at the start of every line, so a line end and a
      // `<br />` stack up; collapse them first or every line becomes a paragraph.
      .replace(/\n\s*<br\s*\/?>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/?p[^>]*>/gi, "\n")
      .replace(/<\/?(?:span|div|font|tbody|tr|td|table)[^>]*>/gi, ""),
  ).replace(/\n{3,}/g, "\n\n");

  // Media and links first: their payload must not be escaped or linkified again.
  text = text.replace(/\[img(?:=[^\]]*)?\]([\s\S]*?)\[\/img\]/gi, (_, url: string) => {
    const src = safeUrl(url);
    return src ? keep(`<img src="${src}" alt="" loading="lazy" decoding="async" />`) : "";
  });

  text = text.replace(/\[url=([^\]]+)\]([\s\S]*?)\[\/url\]/gi, (_, url: string, label: string) => {
    const href = safeUrl(url);
    if (!href) return label;
    const inner = escapeHtml(decodeEntities(label.trim())) || href;
    return keep(`<a href="${href}" target="_blank" rel="noreferrer noopener">${inner}</a>`);
  });

  text = text.replace(/\[url\]([\s\S]*?)\[\/url\]/gi, (_, url: string) => {
    const href = safeUrl(url);
    if (!href) return url;
    return keep(`<a href="${href}" target="_blank" rel="noreferrer noopener">${href}</a>`);
  });

  // Everything else is plain text until proven otherwise.
  text = escapeHtml(text);

  const wrappers: Array<{ tag: string; open: string; close: string }> = [
    { tag: "b", open: "<strong>", close: "</strong>" },
    { tag: "i", open: "<em>", close: "</em>" },
    { tag: "u", open: '<span class="bb-u">', close: "</span>" },
    { tag: "s", open: "<s>", close: "</s>" },
    { tag: "center", open: '<div class="bb-center">', close: "</div>" },
    { tag: "quote", open: "<blockquote>", close: "</blockquote>" },
    { tag: "code", open: "<pre>", close: "</pre>" },
    { tag: "heading", open: "<h3>", close: "</h3>" },
    { tag: "spoiler", open: '<details class="bb-spoiler"><summary>…</summary><div>', close: "</div></details>" },
  ];
  for (const { tag, open, close } of wrappers) {
    text = text.replace(new RegExp(`\\[${tag}(?:=[^\\]]*)?\\]`, "gi"), open);
    text = text.replace(new RegExp(`\\[\\/${tag}\\]`, "gi"), close);
  }

  text = text.replace(/\[size=([^\]]+)\]/gi, (_, size: string) => {
    const cls = sizeClass(size);
    return cls ? `<span class="${cls}">` : "<span>";
  });
  text = text.replace(/\[\/size\]/gi, "</span>");

  text = text.replace(/\[color=([^\]]+)\]/gi, (_, color: string) => `<span${colorStyle(color)}>`);
  text = text.replace(/\[\/color\]/gi, "</span>");

  // Lists: `[*]` opens an item, a new one closes the previous.
  text = text.replace(/\[list(?:=[^\]]*)?\]/gi, "<ul>");
  text = text.replace(/\[\/list\]/gi, "</ul>");
  text = text.replace(/\[\*\]\s*/gi, "</li><li>");
  text = text.replace(/<ul>(\s*)<\/li>/gi, "<ul>$1");

  // Markdown-ish bold that authors mix in.
  text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");

  // Bare URLs → links (the placeholders above keep real anchors out of reach).
  text = text.replace(/(^|[\s(])(https?:\/\/[^\s<>"']+)/gi, (_, lead: string, url: string) => {
    const trailing = /[.,;:)]$/.test(url) ? url.slice(-1) : "";
    const clean = trailing ? url.slice(0, -1) : url;
    return `${lead}${keep(`<a href="${clean}" target="_blank" rel="noreferrer noopener">${clean}</a>`)}${trailing}`;
  });

  // List markers leave a stray break inside the items; drop it before splitting.
  text = text.replace(/<li>\s*<br\s*\/?>/gi, "<li>").replace(/<br\s*\/?>\s*<\/li>/gi, "</li>");

  // Split prose from block elements so a list never ends up wrapped in a <p>.
  const BLOCK_ELEMENT =
    /(<ul>[\s\S]*?<\/ul>|<blockquote>[\s\S]*?<\/blockquote>|<pre>[\s\S]*?<\/pre>|<h3>[\s\S]*?<\/h3>|<details[\s\S]*?<\/details>|<div class="bb-center">[\s\S]*?<\/div>)/i;

  const blocks = text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .flatMap((block) =>
      block
        .split(BLOCK_ELEMENT)
        .map((segment) => segment.trim())
        .filter(Boolean)
        .map((segment) => {
          if (/^<(ul|blockquote|pre|h3|details|div)/i.test(segment)) return segment;
          return `<p>${segment.replace(/\n/g, "<br />")}</p>`;
        }),
    );

  // Restore stashed HTML after the paragraph pass so anchors keep their place.
  return blocks
    .join("")
    .replace(new RegExp(`${PLACEHOLDER}(\\d+)${PLACEHOLDER}`, "g"), (_, index: string) => stash[Number(index)] ?? "");
}

export default renderNexusBbcode;
