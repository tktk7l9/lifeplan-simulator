import { describe, it, expect } from "vitest";
import {
  basicDeduction,
  calcIncomeTax,
  calcNetIncome,
  calcRetirementAllowanceNet,
  calcSocialInsurance,
  calcTotalIncome,
  dependentDeduction,
  employmentIncomeDeduction,
  spouseDeduction,
  toEarnedIncome,
  usableHousingLoanCredit,
} from "../tax";

describe("employmentIncomeDeduction", () => {
  it.each([
    // salary, 2026 and 2027, from 2028
    [50, 50, 50],
    [100, 74, 69],
    [203, 74, 69],
    [220, 74, 74],
    [360, 116, 116],
    [660, 176, 176],
    [850, 195, 195],
    [2000, 195, 195],
  ])("salary %i: %i, then %i from 2028", (salary, until2027, from2028) => {
    expect(employmentIncomeDeduction(salary, 2026)).toBeCloseTo(until2027, 6);
    expect(employmentIncomeDeduction(salary, 2027)).toBeCloseTo(until2027, 6);
    expect(employmentIncomeDeduction(salary, 2028)).toBeCloseTo(from2028, 6);
  });
});

describe("basicDeduction", () => {
  it.each([
    [0, 104, 99],
    [132, 104, 99],
    [133, 104, 62],
    [489, 104, 62],
    [490, 67, 62],
    [655, 67, 62],
    [656, 62, 62],
    [2350, 62, 62],
    [2351, 48, 48],
    [2401, 32, 32],
    [2451, 16, 16],
    [2501, 0, 0],
  ])("total income %i: %i, then %i from 2028", (totalIncome, until2027, from2028) => {
    expect(basicDeduction(totalIncome, 2026)).toBe(until2027);
    expect(basicDeduction(totalIncome, 2027)).toBe(until2027);
    expect(basicDeduction(totalIncome, 2028)).toBe(from2028);
  });
});

describe("spouseDeduction", () => {
  it.each([
    // spouse's total income, income tax, resident tax
    [0, 38, 33],
    [62, 38, 33],
    [63, 38, 33],
    [95, 38, 33],
    [96, 36, 33],
    [105, 31, 31],
    [133, 3, 3],
    [134, 0, 0],
  ])("spouse with a total income of %i", (spouseIncome, incomeTax, residentTax) => {
    expect(spouseDeduction(500, spouseIncome, 40)).toEqual({ incomeTax, residentTax });
  });

  it("is larger for a spouse aged 70 or over", () => {
    expect(spouseDeduction(500, 0, 69)).toEqual({ incomeTax: 38, residentTax: 33 });
    expect(spouseDeduction(500, 0, 70)).toEqual({ incomeTax: 48, residentTax: 38 });
  });

  it("shrinks in thirds above a taxpayer income of 9M yen and ends above 10M", () => {
    expect(spouseDeduction(900, 0, 40)).toEqual({ incomeTax: 38, residentTax: 33 });
    expect(spouseDeduction(901, 0, 40)).toEqual({ incomeTax: 26, residentTax: 22 });
    expect(spouseDeduction(951, 0, 40)).toEqual({ incomeTax: 13, residentTax: 11 });
    expect(spouseDeduction(1001, 0, 40)).toEqual({ incomeTax: 0, residentTax: 0 });
  });
});

describe("dependentDeduction", () => {
  it.each([
    [15, 0, 0],
    [16, 38, 33],
    [18, 38, 33],
    [19, 63, 45],
    [22, 63, 45],
    [23, 0, 0],
  ])("child aged %i", (age, incomeTax, residentTax) => {
    expect(dependentDeduction(age)).toEqual({ incomeTax, residentTax });
  });
});

describe("calcSocialInsurance", () => {
  it("the cap of the employees' pension rises until 2029, and pay under it costs the same", () => {
    const premium = (salary: number, year: number) => calcSocialInsurance(employee(salary), 30, year);
    expect(premium(1000, 2027) - premium(1000, 2026)).toBeCloseTo((792 - 780) * 0.0915, 6);
    expect(premium(1000, 2030) - premium(1000, 2026)).toBeCloseTo((900 - 780) * 0.0915, 6);
    expect(premium(1000, 2040)).toBeCloseTo(premium(1000, 2030), 6);
    expect(premium(700, 2030)).toBeCloseTo(premium(700, 2026), 6);
  });

  const employee = (salary: number) => toEarnedIncome({ main: salary }, "employee");
  const freelance = (income: number) => toEarnedIncome({ main: income }, "freelance");

  it("adds the long-term care premium from 40", () => {
    const diff = calcSocialInsurance(employee(500), 40, 2026) - calcSocialInsurance(employee(500), 39, 2026);
    expect(diff).toBeCloseTo(500 * 0.0081, 6);
  });

  it("stops the employees' pension at 70", () => {
    const diff = calcSocialInsurance(employee(500), 69, 2026) - calcSocialInsurance(employee(500), 70, 2026);
    expect(diff).toBeCloseTo(500 * 0.0915, 6);
  });

  it("charges a side business nothing while the company plan applies", () => {
    const withSide = toEarnedIncome({ main: 500, side: 100 }, "employee");
    expect(calcSocialInsurance(withSide, 30, 2026)).toBeCloseTo(calcSocialInsurance(employee(500), 30, 2026), 6);
  });

  it("stops the National Pension premium at 60 and caps the National Health Insurance", () => {
    expect(calcSocialInsurance(freelance(500), 59, 2026) - calcSocialInsurance(freelance(500), 60, 2026)).toBeCloseTo(21.504, 6);
    expect(calcSocialInsurance(freelance(3000), 39, 2026)).toBeCloseTo(96 + 21.504, 6);
    expect(calcSocialInsurance(freelance(3000), 40, 2026)).toBeCloseTo(113 + 21.504, 6);
  });

  it("uses the National Pension premium of 2027 from April 2027", () => {
    const pension = (year: number) => calcSocialInsurance(freelance(500), 59, year) - calcSocialInsurance(freelance(500), 60, year);
    expect(pension(2027)).toBeCloseTo(1.792 * 3 + 1.829 * 9, 6);
    expect(pension(2028)).toBeCloseTo(1.829 * 12, 6);
  });
});

describe("iDeCo", () => {
  it("deducts iDeCo contributions until 69", () => {
    const net = (age: number, idecoMonthly: number) => calcNetIncome(800, "employee", age, idecoMonthly, undefined, 2026);
    expect(net(69, 2)).toBeGreaterThan(net(69, 0));
    expect(net(70, 2)).toBe(net(70, 0));
  });
});

describe("income tax", () => {
  // Official quick calculation: taxable income × rate − deduction, plus the 2.1% reconstruction tax
  it.each([
    [195, 9.75],
    [330, 23.25],
    [695, 96.25],
    [900, 143.4],
    [1800, 440.4],
    [4000, 1320.4],
    [5000, 1770.4],
  ])("taxable income %i", (taxable, tax) => {
    expect(calcIncomeTax(taxable)).toBeCloseTo(tax * 1.021, 6);
  });

  it("the 650k yen deduction of a blue return applies to business income only", () => {
    expect(calcTotalIncome(toEarnedIncome({ main: 500 }, "freelance"), 2026)).toBe(435);
    expect(calcTotalIncome(toEarnedIncome({ main: 50 }, "freelance"), 2026)).toBe(0);
    expect(calcTotalIncome(toEarnedIncome({ main: 500, side: 60 }, "employee"), 2026)).toBe(356 + 60);
  });
});

describe("calcRetirementAllowanceNet", () => {
  it("is tax-free within the deduction", () => {
    expect(calcRetirementAllowanceNet(800, 20)).toBe(800);
    expect(calcRetirementAllowanceNet(870, 21)).toBe(870);
    expect(calcRetirementAllowanceNet(80, 1)).toBe(80);
  });

  it("taxes half of the rest", () => {
    // 2,000 − 800 = 1,200 → 600 taxable: income tax (600 × 20% − 42.75) × 1.021, resident tax 60
    expect(calcRetirementAllowanceNet(2000, 20)).toBeCloseTo(2000 - 77.25 * 1.021 - 60, 6);
  });
});

describe("usableHousingLoanCredit", () => {
  it("uses the income tax first, then at most 97,500 yen of the resident tax", () => {
    expect(usableHousingLoanCredit(21, { net: 0, incomeTax: 30, taxableIncome: 300 })).toBe(21);
    expect(usableHousingLoanCredit(21, { net: 0, incomeTax: 5, taxableIncome: 100 })).toBe(10);
    expect(usableHousingLoanCredit(21, { net: 0, incomeTax: 9, taxableIncome: 300 })).toBe(18.75);
    expect(usableHousingLoanCredit(21, { net: 0, incomeTax: 0, taxableIncome: 0 })).toBe(0);
  });
});
