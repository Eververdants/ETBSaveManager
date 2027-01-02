/**
 * Nexus mod descriptions arrive as BBCode with a few HTML leftovers mixed in
 * (`<br />`, raw `<a>`/`<img>`, numeric entities such as `&#92;`) and the odd bit
 * of Markdown (`**bold**`). This converts what actually shows up in the Escape
 * the Backrooms library into safe HTML: everything is escaped first, media/links
 * are stashed behind placeholders so their URLs are never re-processed, and only
 * `http(s)` targets survive.
 */

const PLACEHOLDER = "\u0000";

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  laquo: "«",
  raquo: "»",
  copy: "©",
  reg: "®",
  trade: "™",
  times: "×",
  middot: "·",
};

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Decode named *and* numeric references (`&#92;` is a backslash — Nexus uses it a lot). */
function decodeEntities(text: string): string {
  return text.replace(/&(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]{1,10});/gi, (match, body: string) => {
    if (body.startsWith("#")) {
      const hex = body[1] === "x" || body[1] === "X";
      const code = Number.parseInt(hex ? body.slice(2) : body.slice(1), hex ? 16 : 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return match;
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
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
  if (/^#[0-9a-f]{3,8}$/i.test(value)) return ` style="color:${value}"`;
  // A few authors use plain names instead of hex.
  if (/^[a-z]{3,20}$/i.test(value)) return ` style="color:${value}"`;
  return "";
}

/**
 * Close the last item of every list before its `</ul>` and drop empty items
 * and lists. An item that is already closed stays untouched — whitespace
 * between `</li>` and `</ul>` must still count as closed, otherwise a stray
 * `</li>` is inserted after the whitespace.
 */
export function closeOpenListItems(html: string): string {
  return html
    .replace(/(<\/li>)?(\s*)<\/ul>/gi, (match, closed: string | undefined, space: string) =>
      closed ? match : `${space}</li></ul>`,
    )
    .replace(/<li>\s*<\/li>/g, "")
    .replace(/<ul>\s*(?:<\/li>\s*)?<\/ul>/gi, "");
}

export function renderNexusBbcode(raw: string): string {
  if (!raw.trim()) return "";

  const stash: string[] = [];
  const keep = (html: string) => `${PLACEHOLDER}${stash.push(html) - 1}${PLACEHOLDER}`;

  // A literal NUL in the source text would collide with the stash placeholder
  // and corrupt the restoration pass below, so it is stripped up front.
  // (split/join rather than a regex: NUL is a control character and a /\u0000/
  // literal trips the no-control-regex lint rule.)
  let text = decodeEntities(
    raw
      .split("\u0000")
      .join("")
      .replace(/\r\n/g, "\n")
      // Nexus authors put `<br />` at the start of every line, so a line end and a
      // `<br />` stack up; collapse them first or every line becomes a paragraph.
      .replace(/\n\s*<br\s*\/?>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/?p[^>]*>/gi, "\n")
      .replace(/<\/?(?:span|div|font|tbody|tr|td|table)[^>]*>/gi, ""),
  ).replace(/\n{3,}/g, "\n\n");

  // Media and links first: their payload must not be escaped or linkified again.
  // Raw HTML anchors/images are handled here too — authors paste them as often as BBCode.
  text = text.replace(/<img\s[^>]*src=["']([^"']+)["'][^>]*>/gi, (_, url: string) => {
    const src = safeUrl(url);
    return src ? keep(`<img src="${src}" alt="" loading="lazy" decoding="async" />`) : "";
  });

  text = text.replace(/<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, url: string, label: string) => {
    const href = safeUrl(url);
    const inner = escapeHtml(decodeEntities(label.replace(/<[^>]+>/g, "").trim())) || href || "";
    if (!href) return inner;
    return keep(`<a href="${href}" target="_blank" rel="noreferrer noopener">${inner}</a>`);
  });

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
    // `[font=Arial]` has no meaning outside the author's machine: keep the text, drop the face.
    { tag: "font", open: "<span>", close: "</span>" },
    { tag: "sub", open: "<sub>", close: "</sub>" },
    { tag: "sup", open: "<sup>", close: "</sup>" },
    { tag: "spoiler", open: '<details class="bb-spoiler"><summary>…</summary><div>', close: "</div></details>" },
  ];
  for (const { tag, open, close } of wrappers) {
    text = text.replace(new RegExp(`\\[${tag}(?:=[^\\]]*)?\\]`, "gi"), open);
    text = text.replace(new RegExp(`\\[\\/${tag}\\]`, "gi"), close);
  }

  // Same tags pasted as HTML (`<b>`, `<u>`…) — normalise them to the same output.
  const htmlAliases: Array<{ open: RegExp; close: RegExp; openTag: string; closeTag: string }> = [
    { open: /<(?:b|strong)>/gi, close: /<\/(?:b|strong)>/gi, openTag: "<strong>", closeTag: "</strong>" },
    { open: /<(?:i|em)>/gi, close: /<\/(?:i|em)>/gi, openTag: "<em>", closeTag: "</em>" },
    { open: /<u>/gi, close: /<\/u>/gi, openTag: '<span class="bb-u">', closeTag: "</span>" },
    { open: /<s>/gi, close: /<\/s>/gi, openTag: "<s>", closeTag: "</s>" },
  ];
  for (const { open, close, openTag, closeTag } of htmlAliases) {
    text = text.replace(open, openTag).replace(close, closeTag);
  }

  text = text.replace(/\[size=([^\]]+)\]/gi, (_, size: string) => {
    const cls = sizeClass(size);
    return cls ? `<span class="${cls}">` : "<span>";
  });
  text = text.replace(/\[\/size\]/gi, "</span>");

  text = text.replace(/\[color=([^\]]+)\]/gi, (_, color: string) => `<span${colorStyle(color)}>`);
  text = text.replace(/\[\/color\]/gi, "</span>");

  // Lists: `[*]` opens an item, a new one closes the previous; `[/*]` closes one
  // explicitly and carries no content of its own.
  text = text.replace(/\[list(?:=[^\]]*)?\]/gi, "<ul>");
  text = text.replace(/\[\/list\]/gi, "</ul>");
  text = text.replace(/\[\/\*\]/gi, "");
  text = text.replace(/\[\*\]\s*/gi, "</li><li>");
  text = text.replace(/<ul>(\s*)<\/li>/gi, "<ul>$1");
  // Whichever way the author ended the last item, close it before the list does.
  text = closeOpenListItems(text);

  // Markdown-ish bold that authors mix in.
  text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");

  // Bare URLs → links (the placeholders above keep real anchors out of reach).
  text = text.replace(/(^|[\s(])(https?:\/\/[^\s<>"']+)/gi, (_, lead: string, url: string) => {
    let trailing = /[.,;:]$/.test(url) ? url.slice(-1) : "";
    let clean = trailing ? url.slice(0, -1) : url;
    // A trailing ')' is only sentence punctuation when the URL has more
    // closing than opening parens (e.g. Wikipedia's "/Foo_(bar)").
    if (clean.endsWith(")")) {
      const opens = (clean.match(/\(/g) ?? []).length;
      const closes = (clean.match(/\)/g) ?? []).length;
      if (closes > opens) {
        trailing = `)${trailing}`;
        clean = clean.slice(0, -1);
      }
    }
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
