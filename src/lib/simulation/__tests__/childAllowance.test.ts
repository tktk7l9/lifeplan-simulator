import { describe, expect, it } from "vitest";
import { calcChildAllowance } from "../childAllowance";

describe("calcChildAllowance", () => {
  it.each([
    ["not born yet", [-1], 0],
    ["under 3", [0], 18],
    ["from 3", [3], 12],
    ["17", [17], 12],
    ["half of the year in which the child turns 18", [18], 6],
    ["over", [19], 0],
  ])("%s", (_, ages, expected) => {
    expect(calcChildAllowance(ages)).toBe(expected);
  });

  it("adds up to about 2.4 million yen for one child", () => {
    const total = Array.from({ length: 23 }, (_, age) => calcChildAllowance([age])).reduce((a, b) => a + b, 0);
    expect(total).toBe(240);
  });

  it("pays 30,000 yen a month from the third child, whatever the order of the input", () => {
    expect(calcChildAllowance([10, 7, 1])).toBe(12 + 12 + 36);
    expect(calcChildAllowance([1, 10, 7])).toBe(12 + 12 + 36);
    expect(calcChildAllowance([10, 7, 4, 1])).toBe(12 + 12 + 36 + 36);
  });

  it("counts older children up to the university age when finding the third child", () => {
    expect(calcChildAllowance([21, 15, 12])).toBe(0 + 12 + 36);
    expect(calcChildAllowance([22, 15, 12])).toBe(12 + 12);
  });
});
