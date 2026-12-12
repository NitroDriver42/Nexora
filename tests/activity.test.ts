import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createActivity, leavesPage, MAX_NAVIGATION_MS, MIN_BUSY_MS, startsNavigation, type ActivityState } from "@/lib/activity";

function setup() {
  const changes: ActivityState[] = [];
  const activity = createActivity({ onChange: (state) => changes.push(state) });
  return { activity, changes };
}

describe("activiteit en navigatie", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("pulseert minstens even lang, ook bij een snelle meting", () => {
    const { activity, changes } = setup();
    const end = activity.begin();
    expect(activity.state).toEqual({ navigating: false, busy: true });
    vi.advanceTimersByTime(50);
    end();
    expect(activity.state.busy).toBe(true);
    vi.advanceTimersByTime(MIN_BUSY_MS - 60);
    expect(activity.state.busy).toBe(true);
    vi.advanceTimersByTime(20);
    expect(activity.state.busy).toBe(false);
    expect(changes).toEqual([{ navigating: false, busy: true }, { navigating: false, busy: false }]);
  });

  it("stopt pas als al het werk klaar is, en een dubbele afmelding telt niet", () => {
    const { activity } = setup();
    const first = activity.begin();
    const second = activity.begin();
    vi.advanceTimersByTime(MIN_BUSY_MS);
    first();
    first();
    expect(activity.state.busy).toBe(true);
    second();
    expect(activity.state.busy).toBe(false);
  });

  it("nieuw werk tijdens de nalooptijd houdt het logo aan", () => {
    const { activity, changes } = setup();
    activity.begin()();
    vi.advanceTimersByTime(MIN_BUSY_MS / 2);
    const end = activity.begin();
    vi.advanceTimersByTime(MIN_BUSY_MS);
    expect(activity.state.busy).toBe(true);
    end();
    expect(activity.state.busy).toBe(false);
    expect(changes).toHaveLength(2);
  });

  it("houdt een belofte bij, ook als die mislukt", async () => {
    const { activity } = setup();
    const ok = activity.track(Promise.resolve(42));
    expect(activity.state.busy).toBe(true);
    await expect(ok).resolves.toBe(42);
    const failed = activity.track(Promise.reject(new Error("weg")));
    await expect(failed).rejects.toThrow("weg");
    vi.advanceTimersByTime(MIN_BUSY_MS);
    expect(activity.state.busy).toBe(false);
  });

  it("navigatie toont de sluier tot het adres verandert", () => {
    const { activity } = setup();
    activity.startNavigation();
    expect(activity.state).toEqual({ navigating: true, busy: true });
    vi.advanceTimersByTime(MIN_BUSY_MS);
    activity.endNavigation();
    expect(activity.state).toEqual({ navigating: false, busy: false });
    activity.endNavigation();
    expect(activity.state.navigating).toBe(false);
  });

  it("een navigatie die nooit afrondt, stopt vanzelf", () => {
    const { activity } = setup();
    activity.startNavigation();
    vi.advanceTimersByTime(MAX_NAVIGATION_MS - 1);
    expect(activity.state.navigating).toBe(true);
    vi.advanceTimersByTime(1);
    expect(activity.state.navigating).toBe(false);
  });
});

describe("welke klik laadt een andere pagina", () => {
  const here = "https://nexora.test/alerts?status=open";
  const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };

  it("andere pagina of andere filters: ja", () => {
    expect(startsNavigation({ href: "/dashboard" }, click, here)).toBe(true);
    expect(startsNavigation({ href: "/alerts?status=closed" }, click, here)).toBe(true);
    expect(startsNavigation({ href: "https://nexora.test/risks" }, click, here)).toBe(true);
    expect(startsNavigation({ href: "/dashboard", target: "_self" }, click, here)).toBe(true);
  });

  it("nieuw tabblad, download, ander domein, API of anker: nee", () => {
    expect(startsNavigation({ href: "/dashboard" }, { ...click, ctrlKey: true }, here)).toBe(false);
    expect(startsNavigation({ href: "/dashboard" }, { ...click, metaKey: true }, here)).toBe(false);
    expect(startsNavigation({ href: "/dashboard" }, { ...click, shiftKey: true }, here)).toBe(false);
    expect(startsNavigation({ href: "/dashboard" }, { ...click, button: 1 }, here)).toBe(false);
    expect(startsNavigation({ href: "/dashboard", target: "_blank" }, click, here)).toBe(false);
    expect(startsNavigation({ href: "/api/export", download: true }, click, here)).toBe(false);
    expect(startsNavigation({ href: "https://elders.test/" }, click, here)).toBe(false);
    expect(startsNavigation({ href: "/api/live" }, click, here)).toBe(false);
    expect(startsNavigation({ href: "#details" }, click, here)).toBe(false);
    expect(startsNavigation({ href: "/alerts?status=open#lijst" }, click, here)).toBe(false);
  });

  it("leavesPage vergelijkt pad en filters", () => {
    expect(leavesPage("/alerts?status=open", here)).toBe(false);
    expect(leavesPage("/alerts", here)).toBe(true);
    expect(leavesPage("::", "geen adres")).toBe(false);
  });
});
