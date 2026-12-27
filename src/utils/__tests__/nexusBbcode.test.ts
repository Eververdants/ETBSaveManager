import { describe, expect, it } from "vitest";
import { renderNexusBbcode } from "@/utils/nexusBbcode";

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
});
