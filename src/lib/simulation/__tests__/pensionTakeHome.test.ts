import { describe, expect, it } from "vitest";
import { calcPensionDeductions, pensionToIncome } from "../pensionTakeHome";

const YEAR = 2026;
const CARE = 7.47;
const PER_PERSON = 5.7434;
const RATE = 0.1042;

describe("pensionToIncome", () => {
  it.each([
    [84.7, 0],
    [110, 0],
    [200, 90],
    [350, 235], // the example of the tax agency: 3.5M × 75% − 275,000
    [500, 356.5],
    [900, 709.5],
    [1200, 1004.5],
  ])("a pension of %i leaves %d", (pension, income) => {
    expect(pensionToIncome(pension)).toBeCloseTo(income, 6);
  });

  it("has no jump between the bands", () => {
    for (const edge of [330, 410, 770, 1000]) {
      expect(pensionToIncome(edge + 0.0001)).toBeCloseTo(pensionToIncome(edge), 3);
    }
  });
});

describe("calcPensionDeductions", () => {
  const single = (pension: number, age = 75) => calcPensionDeductions([{ age, pension }], YEAR)[0];

  it("nobody with a pension: nothing to take off", () => {
    expect(calcPensionDeductions([], YEAR)).toEqual([]);
  });

  it("basic pension only: long-term care and 30% of the per-person medical premium, no tax", () => {
    expect(single(84.7)).toBeCloseTo(CARE + PER_PERSON * 0.3, 6);
  });

  it.each([
    [195, 0.5], // 85 − 15 = 70, up to 43 + 31
    [210, 0.8], // 100 − 15 = 85, up to 43 + 57
  ])("%i: %d of the per-person premium, no income tax, some resident tax", (pension, share) => {
    const insurance = CARE + PER_PERSON * share + (pension - 110 - 43) * RATE;
    const residentTax = (pension - 110 - insurance - 43) * 0.1 + 0.5;
    expect(single(pension)).toBeCloseTo(insurance + residentTax, 6);
  });

  it("the full per-person premium and income tax with a higher pension", () => {
    const insurance = CARE + PER_PERSON + (300 - 110 - 43) * RATE;
    const incomeTax = (190 - insurance - 104) * 0.05 * 1.021;
    const residentTax = (190 - insurance - 43) * 0.1 + 0.5;
    expect(single(300)).toBeCloseTo(insurance + incomeTax + residentTax, 6);
  });

  it("the medical premium stops at the cap", () => {
    // One more yen of pension is only taxed, not charged again
    const more = single(3001) - single(3000);
    expect(more).toBeLessThan(0.6);
    expect(more).toBeGreaterThan(0.5);
  });

  it("a couple is judged together, and the higher pension takes the spouse deduction", () => {
    const [main, spouse] = calcPensionDeductions([{ age: 68, pension: 200 }, { age: 66, pension: 84.7 }], YEAR);
    // 90 − 15 = 75, up to 43 + 31 × 2: half of the per-person premium for both
    expect(spouse).toBeCloseTo(CARE + PER_PERSON * 0.5, 6);
    // A total income of 90 is under the couple's exemption of 101: no resident tax
    expect(main).toBeCloseTo(CARE + PER_PERSON * 0.5 + (90 - 43) * RATE, 6);
    // The order of the two does not matter
    expect(calcPensionDeductions([{ age: 66, pension: 84.7 }, { age: 68, pension: 200 }], YEAR)).toEqual([spouse, main]);
  });

  it("two people with their own pensions raise the line for the reduction by 100,000 yen", () => {
    // (75 − 15) × 2 = 120: over 43 + 10 + 31 × 2 = 115, up to 43 + 10 + 57 × 2
    const [first, second] = calcPensionDeductions([{ age: 70, pension: 185 }, { age: 70, pension: 185 }], YEAR);
    const insurance = CARE + PER_PERSON * 0.8 + (75 - 43) * RATE;
    expect(second).toBeCloseTo(insurance + (75 - insurance - 43) * 0.1 + 0.5, 6);
    // The first one gets the spouse special deduction, which removes the resident tax except the levy
    expect(first).toBeCloseTo(insurance + 0.5, 6);
  });

  it("a dependent of a working partner pays for long-term care only", () => {
    const [deduction] = calcPensionDeductions([{ age: 67, pension: 84.7, isDependent: true }], YEAR);
    expect(deduction).toBeCloseTo(CARE, 6);
  });

  it("never takes more than the pension", () => {
    expect(single(5)).toBe(5);
    expect(single(0)).toBe(0);
  });

  it("a higher pension always leaves more", () => {
    let last = -1;
    for (let pension = 0; pension <= 1500; pension += 25) {
      const left = pension - single(pension);
      expect(left).toBeGreaterThanOrEqual(last);
      last = left;
    }
  });
});
