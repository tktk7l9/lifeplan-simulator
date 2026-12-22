import { describe, it, expect } from "vitest";
import {
  addContributionYear,
  BASIC_PENSION_MONTHLY,
  calcPensionMonthly,
  contributionsFromRecord,
  estimatePastContributions,
} from "../pension";

const none = { basicYears: 0, employeeIncomeTotal: 0 };

describe("addContributionYear", () => {
  it("counts the basic pension from 20 to 59 and the employees' pension up to 69", () => {
    expect(addContributionYear(none, 19, 300, true, 2026)).toEqual({ basicYears: 0, employeeIncomeTotal: 300 });
    expect(addContributionYear(none, 20, 300, false, 2026)).toEqual({ basicYears: 1, employeeIncomeTotal: 0 });
    expect(addContributionYear(none, 59, 300, true, 2026)).toEqual({ basicYears: 1, employeeIncomeTotal: 300 });
    expect(addContributionYear(none, 60, 300, true, 2026)).toEqual({ basicYears: 0, employeeIncomeTotal: 300 });
    expect(addContributionYear(none, 70, 300, true, 2026)).toEqual(none);
  });

  it("caps the yearly remuneration at 7.8M yen", () => {
    expect(addContributionYear(none, 40, 2000, true, 2026).employeeIncomeTotal).toBe(780);
    // The cap goes up in September of 2027 (65 to 68), 2028 (71) and 2029 (75)
    expect([2027, 2028, 2029, 2030, 2050].map((y) => addContributionYear(none, 40, 2000, true, y).employeeIncomeTotal)).toEqual([
      792, 828, 868, 900, 900,
    ]);
  });
});

describe("estimatePastContributions", () => {
  const person = { retirementAge: 65, annualIncome: 500, growthRate: 0 };

  it("assumes the basic pension from 20 and the employees' pension from 22", () => {
    expect(estimatePastContributions({ ...person, age: 30, inEmployeesPension: true })).toEqual({
      basicYears: 10,
      employeeIncomeTotal: 8 * 500,
    });
    expect(estimatePastContributions({ ...person, age: 30, inEmployeesPension: false })).toEqual({
      basicYears: 10,
      employeeIncomeTotal: 0,
    });
  });

  it("goes back from today's income at the growth rate", () => {
    const { employeeIncomeTotal } = estimatePastContributions({
      ...person, age: 24, growthRate: 10, inEmployeesPension: true,
    });
    expect(employeeIncomeTotal).toBeCloseTo(500 / 1.1 + 500 / 1.21, 6);
  });

  it("stops at retirement for someone who has already retired", () => {
    expect(estimatePastContributions({ ...person, age: 80, inEmployeesPension: true })).toEqual({
      basicYears: 40,
      employeeIncomeTotal: 43 * 500,
    });
  });

  it("is empty for someone younger than 20", () => {
    expect(estimatePastContributions({ ...person, age: 18, inEmployeesPension: true })).toEqual(none);
  });
});

describe("calcPensionMonthly", () => {
  it("pays the basic part in proportion to 40 years, never more", () => {
    expect(calcPensionMonthly({ basicYears: 20, employeeIncomeTotal: 0 })).toBeCloseTo(BASIC_PENSION_MONTHLY / 2, 6);
    expect(calcPensionMonthly({ basicYears: 45, employeeIncomeTotal: 0 })).toBe(BASIC_PENSION_MONTHLY);
  });

  it("matches the official formula for the earnings-related part", () => {
    // average remuneration 300,000 yen × 5.481/1000 × 480 months / 12 = 65,772 yen a month
    const c = contributionsFromRecord({ totalMonths: 480, employeeMonths: 480, avgStandardMonthly: 300000 });
    expect(calcPensionMonthly(c)).toBeCloseTo(BASIC_PENSION_MONTHLY + 6.5772, 6);
  });
});
