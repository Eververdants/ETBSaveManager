import { beforeEach, describe, expect, it, vi } from "vitest";
import { useNotificationStore } from "@/services/notificationService";
import { MAX_ACTIVE_TOASTS } from "@/utils/ui/toastLayout";

beforeEach(() => {
  useNotificationStore.setState({ items: [] });
});

describe("notificationService", () => {
  it("merges identical prompts, refreshes their timer, and increments count", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const store = useNotificationStore.getState();
    const first = store.add({ message: "已保存", type: "success" });
    vi.setSystemTime(1500);
    const second = useNotificationStore.getState().add({ message: "已保存", type: "success", duration: 5000 });
    const other = useNotificationStore.getState().add({ message: "已保存", type: "info" });

    expect(second).toBe(first);
    expect(other).not.toBe(first);
    const items = useNotificationStore.getState().items;
    expect(items).toHaveLength(2);
    expect(items.find((item) => item.id === first)).toMatchObject({
      count: 2,
      createdAt: 1500,
      duration: 5000,
    });
    vi.useRealTimers();
  });

  it("fires onClose only once after exit completes, and cancels onClose if reopened mid-exit", () => {
    const onClose = vi.fn();
    const id = useNotificationStore.getState().add({ message: "失败", type: "error", onClose });
    useNotificationStore.getState().remove(id);
    useNotificationStore.getState().remove(id);

    expect(useNotificationStore.getState().items[0]).toMatchObject({ id, closing: true });
    expect(onClose).not.toHaveBeenCalled();

    useNotificationStore.getState().add({ message: "失败", type: "error" });
    expect(useNotificationStore.getState().items[0].closing).toBe(false);
    useNotificationStore.getState().finalizeRemove(id);
    expect(useNotificationStore.getState().items).toHaveLength(1);
    expect(onClose).not.toHaveBeenCalled();

    useNotificationStore.getState().remove(id);
    useNotificationStore.getState().finalizeRemove(id);
    useNotificationStore.getState().finalizeRemove(id);
    expect(useNotificationStore.getState().items).toHaveLength(0);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("retires the oldest active banner when the stack exceeds the limit", () => {
    const ids: string[] = [];
    for (let i = 0; i < MAX_ACTIVE_TOASTS + 1; i++) {
      ids.push(useNotificationStore.getState().add({ message: `提示 ${i}` }));
    }
    const items = useNotificationStore.getState().items;
    expect(items.find((item) => item.id === ids[0])?.closing).toBe(true);
    expect(items.filter((item) => !item.closing)).toHaveLength(MAX_ACTIVE_TOASTS);
  });

  it("clear() starts exit for every open banner", () => {
    useNotificationStore.getState().add({ message: "A" });
    useNotificationStore.getState().add({ message: "B" });
    useNotificationStore.getState().clear();
    expect(useNotificationStore.getState().items.every((item) => item.closing)).toBe(true);
  });
});
