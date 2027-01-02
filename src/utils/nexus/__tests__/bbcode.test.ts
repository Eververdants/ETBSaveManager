import { describe, expect, it } from "vitest";
import { closeOpenListItems, renderNexusBbcode } from "@/utils/nexus/bbcode";

describe("renderNexusBbcode", () => {
  it("turns Nexus' line breaks and lists into real blocks", () => {
    const html = renderNexusBbcode("[list]\n<br />[*] Fence trap\n<br />[*] Howler trap\n<br />[/list]");
    expect(html).toContain("<ul>");
    expect(html.match(/<li>/g)).toHaveLength(2);
    expect(html).toContain("Fence trap");
    expect(html).not.toContain("[*]");
  });

  it("keeps the markup authors actually type", () => {
    const html = renderNexusBbcode("[b]bold[/b] and **also bold** with [i]italics[/i]");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<strong>also bold</strong>");
    expect(html).toContain("<em>italics</em>");
  });

  it("linkifies bare urls once", () => {
    const html = renderNexusBbcode("Download from https://www.nexusmods.com/escapethebackrooms/mods/7 now");
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('href="https://www.nexusmods.com/escapethebackrooms/mods/7"');
  });

  it("escapes html and refuses script-ish urls", () => {
    const html = renderNexusBbcode(
      "<script>alert(1)</script> [url=javascript:alert(1)]click[/url] [img]javascript:alert(1)[/img]",
    );
    expect(html).not.toContain("<script");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("&lt;script&gt;");
  });

  it("only lets http(s) images through", () => {
    expect(renderNexusBbcode("[img]https://cdn.example.com/a.png[/img]")).toContain("<img");
    expect(renderNexusBbcode("[img]file:///C:/a.png[/img]")).not.toContain("<img");
  });

  it("decodes numeric entities instead of printing them", () => {
    const html = renderNexusBbcode('"EscapeTheBackrooms&#92;Content&#92;Paks" &amp; &#39;quoted&#39; &#x41;');
    expect(html).toContain("EscapeTheBackrooms\\Content\\Paks");
    expect(html).toContain("&amp; 'quoted' A");
    expect(html).not.toContain("&#");
  });

  it("drops font faces, named colours survive, [/*] closes items", () => {
    const html = renderNexusBbcode("[font=Arial][color=red]red text[/color][/font][list][*]one[/*][*]two[/list]");
    expect(html).toContain("red text");
    expect(html).not.toContain("[font");
    expect(html).toContain('style="color:red"');
    expect(html).not.toContain("[/*]");
    expect(html.match(/<li>/g)).toHaveLength(2);
    expect(html).not.toContain("</li></li>");
  });

  it("accepts raw html anchors and drops raw images with bad schemes", () => {
    const html = renderNexusBbcode(
      'Read <a href="https://example.com/doc">the doc</a> <img src="javascript:alert(1)" />',
    );
    expect(html).toContain('<a href="https://example.com/doc"');
    expect(html).toContain("the doc</a>");
    expect(html).not.toContain("<img");
    expect(renderNexusBbcode('<img src="https://cdn.example.com/b.png" />')).toContain("<img");
  });

  it("closes open list items without duplicating a closing tag", () => {
    expect(closeOpenListItems("<ul><li>one  </ul>")).toBe("<ul><li>one  </li></ul>");
    expect(closeOpenListItems("<ul><li>one</li>  </ul>")).toBe("<ul><li>one</li>  </ul>");
    expect(closeOpenListItems("<ul><li>one</li><li>two</li></ul>")).toBe("<ul><li>one</li><li>two</li></ul>");
    expect(closeOpenListItems("<ul>  </ul>")).toBe("");
  });
});
