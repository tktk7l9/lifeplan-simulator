import { describe, expect, it } from "vitest";
import { formatAxis, niceTicks } from "../results/axis";
import { placeEventLabels } from "../results/eventLabels";

describe("formatAxis", () => {
  it.each([
    [0, "0万"], [900, "900万"], [2500, "2,500万"], [-2500, "-2,500万"],
    [10000, "1億"], [12500, "1.25億"], [15000, "1.5億"], [-20000, "-2億"],
  ])("%i → %s", (value, label) => expect(formatAxis(value)).toBe(label));
});

describe("niceTicks", () => {
  it.each([
    [0, 13000, [0, 5000, 10000, 15000]],
    [0, 9800, [0, 2000, 4000, 6000, 8000, 10000]],
    [-700, 13000, [-5000, 0, 5000, 10000, 15000]],
    [-11393, 2100, [-15000, -10000, -5000, 0, 5000]],
  ])("%i to %i", (min, max, ticks) => expect(niceTicks(min, max)).toEqual(ticks));

  it("always covers the data and has at least two ticks", () => {
    for (const [min, max] of [[0, 0], [0, 1], [-3, 0], [0, 123456], [-98765, 4321]]) {
      const ticks = niceTicks(min, max);
      expect(ticks.length).toBeGreaterThanOrEqual(2);
      expect(ticks.length).toBeLessThanOrEqual(8);
      expect(ticks[0]).toBeLessThanOrEqual(min);
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(max);
    }
  });
});

describe("placeEventLabels", () => {
  const event = (age: number, label: string) => ({ age, label, color: "#000" });
  const rows = (pxPerYear: number, ...events: ReturnType<typeof event>[]) =>
    placeEventLabels(events, pxPerYear).map((e) => [e.label, e.row]);

  it("labels far apart share the first row, sorted by age", () => {
    expect(rows(10, event(85, "介護"), event(44, "住宅購入"))).toEqual([["住宅購入", 0], ["介護", 0]]);
  });

  it("labels that would overlap move up, and the first row is used again once it is free", () => {
    expect(rows(4, event(54, "子1大学"), event(57, "子2大学"), event(58, "子1独立"), event(70, "介護")))
      .toEqual([["子1大学", 0], ["子2大学", 1], ["子1独立", 2], ["介護", 0]]);
  });

  it("a wider chart needs fewer rows", () => {
    expect(rows(20, event(54, "子1大学"), event(57, "子2大学"))).toEqual([["子1大学", 0], ["子2大学", 0]]);
  });

  it("two events in the same year never share a row", () => {
    expect(rows(100, event(63, "退職"), event(63, "子3独立"))).toEqual([["退職", 0], ["子3独立", 1]]);
  });
});
