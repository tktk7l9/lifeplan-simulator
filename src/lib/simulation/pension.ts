// Public pension estimate. Amounts are in 10k yen.
//
// Full basic pension of FY2026 (70,608 yen per month): https://www.nenkin.go.jp/oshirase/taisetu/kojin/2026/202604/0401.html
// The amounts stay at today's level: neither the basic nor the earnings-related part grows with prices.

import { currentYear, pensionRemunerationCap } from "./tax";

/** Full basic pension per month (40 years of contributions) */
export const BASIC_PENSION_MONTHLY = 7.0608;
/** The public pension starts at 65, or at retirement when that is later */
export const PENSION_START_AGE = 65;

const BASIC_START_AGE = 20;
const BASIC_END_AGE = 60;
/** Assumed first year of full-time work, used for the years before the simulation starts */
export const CAREER_START_AGE = 22;
const EMPLOYEES_PENSION_END_AGE = 70;
const EARNINGS_RELATED_RATE = 0.005481;

/** Contributions so far */
export interface PensionContributions {
  basicYears: number;
  /** Sum of the yearly remuneration under the employees' pension */
  employeeIncomeTotal: number;
}

/** What a ねんきんネット CSV says about the past, stored with the input */
export interface PensionRecord {
  /** Months in any public pension */
  totalMonths: number;
  /** Months in the employees' pension (厚生年金・共済) */
  employeeMonths: number;
  /** Average standard monthly remuneration in the employees' pension, yen */
  avgStandardMonthly: number;
}

export function contributionsFromRecord(record: PensionRecord): PensionContributions {
  return {
    basicYears: record.totalMonths / 12,
    employeeIncomeTotal: (record.avgStandardMonthly / 10000) * record.employeeMonths,
  };
}

/** One more year of contributions, in the calendar year `year` at `age` */
export function addContributionYear(
  c: PensionContributions,
  age: number,
  annualIncome: number,
  inEmployeesPension: boolean,
  year: number,
): PensionContributions {
  return {
    basicYears: c.basicYears + (age >= BASIC_START_AGE && age < BASIC_END_AGE ? 1 : 0),
    employeeIncomeTotal:
      c.employeeIncomeTotal +
      (inEmployeesPension && age < EMPLOYEES_PENSION_END_AGE ? Math.min(annualIncome, pensionRemunerationCap(year)) : 0),
  };
}

/**
 * Contributions before the simulation starts, for a person without a pension record: the basic pension
 * from age 20, and for employees the employees' pension from age 22, with past income going back from
 * today's at the same growth rate.
 */
export function estimatePastContributions({
  age,
  retirementAge,
  annualIncome,
  growthRate,
  inEmployeesPension,
  thisYear = currentYear(),
}: {
  age: number;
  retirementAge: number;
  annualIncome: number;
  growthRate: number;
  inEmployeesPension: boolean;
  /** Calendar year of the current age */
  thisYear?: number;
}): PensionContributions {
  let c: PensionContributions = { basicYears: 0, employeeIncomeTotal: 0 };
  for (let a = BASIC_START_AGE; a < Math.min(age, retirementAge); a++) {
    const income = annualIncome / Math.pow(1 + growthRate / 100, age - a);
    c = addContributionYear(c, a, income, inEmployeesPension && a >= CAREER_START_AGE, thisYear - (age - a));
  }
  return c;
}

/** Monthly pension from the contributions */
export function calcPensionMonthly({ basicYears, employeeIncomeTotal }: PensionContributions): number {
  return BASIC_PENSION_MONTHLY * Math.min(basicYears / 40, 1) + (employeeIncomeTotal * EARNINGS_RELATED_RATE) / 12;
}
