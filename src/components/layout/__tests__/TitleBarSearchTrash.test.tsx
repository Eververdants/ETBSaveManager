// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TitleBar from "@/components/layout/TitleBar";
import Sidebar from "@/components/layout/Sidebar";
import { t } from "@/i18n/loader";
import type { TrashedArchive } from "@/domain/archive/models";
import { useArchiveStore } from "@/stores/archiveStore";
import { useNexusStore } from "@/stores/nexusStore";
import { useTrashStore } from "@/stores/trashStore";

vi.mock("@/adapters/tauri/archiveAdapter", () => ({
  tauriArchiveAdapter: {
    loadAllArchives: vi.fn(async () => ({ success: true, data: [] })),
    loadTrashedArchives: vi.fn(async () => ({ success: true, data: [] })),
  },
}));

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (media: string) => ({
    matches: false,
    media,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }),
});

HTMLElement.prototype.animate = vi.fn(() => ({ cancel: () => undefined }) as unknown as Animation);

const trashFixtures: TrashedArchive[] = [
  {
    id: 1,
    name: "Alpha",
    difficulty: "Easy",
    mode: "Multiplayer",
    date: "2026-12-26",
    path: "C:/Trash/1.sav.trash",
    originalPath: "C:/Saves/1.sav",
    fileSize: 1024,
  },
  {
    id: 2,
    name: "Beta",
    difficulty: "Hard",
    mode: "Multiplayer",
    date: "2026-12-26",
    path: "C:/Trash/2.sav.trash",
    originalPath: "C:/Saves/2.sav",
    fileSize: 1024,
  },
  {
    id: 3,
    name: "Gamma",
    difficulty: "Easy",
    mode: "Multiplayer",
    date: "2026-12-26",
    path: "C:/Trash/3.sav.trash",
    originalPath: "C:/Saves/3.sav",
    fileSize: 1024,
  },
];

let container: HTMLDivElement;
let root: Root;

function render(element: ReactElement) {
  act(() => root.render(element));
}

function NavigateAway() {
  const navigate = useNavigate();
  return (
    <button type="button" data-testid="go-home" onClick={() => navigate("/")}>
      go
    </button>
  );
}

function AppTree() {
  return (
    <MemoryRouter initialEntries={["/trash"]}>
      <TitleBar />
      <Sidebar />
      <div data-testid="page-route">
        <NavigateAway />
      </div>
    </MemoryRouter>
  );
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);

  useTrashStore.setState({
    items: trashFixtures,
    loading: false,
    loadedOnce: true,
    query: "",
    difficulty: "",
    spotlightPath: null,
  });
  useArchiveStore.setState({ archiveDifficulty: "hard", visibility: "visible" });
  useNexusStore.setState({ query: "mod-query" });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});

describe("Trash in global titlebar search", () => {
  it("scopes query and difficulty to Trash and renders stats inside the titlebar", async () => {
    render(<AppTree />);
    // TitleBarSearch's existing non-mods cleanup resets nexus query on mount; set a
    // sentinel afterwards to prove Trash typing never writes into nexusStore.
    act(() => useNexusStore.getState().setQuery("mod-query"));

    const meta = document.querySelector<HTMLElement>("#titlebar [data-trash-meta]");
    expect(meta).not.toBeNull();
    expect(meta?.textContent).toContain("3");
    const trashNav = document.querySelector('a[href="/trash"]');
    expect(trashNav?.textContent).toContain("3");
    act(() => useTrashStore.getState().setItems((items) => items.slice(0, 1)));
    expect(trashNav?.textContent).toContain("1");
    act(() => useTrashStore.setState({ items: trashFixtures }));

    const input = document.querySelector<HTMLInputElement>('input[role="combobox"]')!;
    expect(input.placeholder).toBe(t("titlebar.searchTrash"));
    expect(input.value).toBe("");

    act(() => {
      window.dispatchEvent(new CustomEvent("open-global-search", { detail: { mode: "open" } }));
    });
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(3);

    const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => {
      valueSetter.call(input, "beta");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });

    expect(useTrashStore.getState().query).toBe("beta");
    expect(useNexusStore.getState().query).toBe("mod-query");
    expect(useArchiveStore.getState().archiveDifficulty).toBe("hard");
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(1);
    expect(document.querySelector("[data-trash-meta]")?.textContent).toContain("1");

    const filterButton = document.querySelector<HTMLButtonElement>(
      `button[aria-label="${t("archiveSearch.filter")}"]`,
    )!;
    act(() => filterButton.click());
    expect(document.body.textContent).toContain(t("archiveSearch.difficulty"));
    expect(document.querySelector('[data-search-view="filter"]')?.textContent).not.toContain(t("archiveSearch.status"));

    const hardLabel = t("createArchive.difficultyLevels.hard");
    const hardButton = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[data-search-view="filter"] button'),
    ).find((button) => button.textContent?.trim() === hardLabel)!;
    act(() => hardButton.click());
    expect(useTrashStore.getState().difficulty).toBe("hard");
    expect(useArchiveStore.getState().archiveDifficulty).toBe("hard");

    // Route change releases Trash-only filters and hides Trash meta, without touching Mods or Home filters.
    act(() => {
      (document.querySelector('[data-testid="go-home"]') as HTMLButtonElement).click();
    });
    expect(useTrashStore.getState().query).toBe("");
    expect(useTrashStore.getState().difficulty).toBe("");
    expect(useNexusStore.getState().query).toBe("mod-query");
    expect(useArchiveStore.getState().archiveDifficulty).toBe("hard");
    expect(document.querySelector("[data-trash-meta]")).toBeNull();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 180));
    });
  });
});
