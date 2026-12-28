// What is left of a pension from age 65: tax, medical and long-term care insurance. Amounts are in 10k yen per year.
//
// Rules of 2026, checked on 2026-12-29:
//   Medical insurance, national average of the plan for people aged 75 and over (5.6083 + 10.17%):
//     https://www.mhlw.go.jp/stf/newpage_72371.html and https://to-mi.jp/data/retiree-insurance-rates
//     (National Health Insurance differs by municipality, so the same average is used from 65 to 74)
//   Reductions for low incomes: https://www.city.adachi.tokyo.jp/koreiryo/kurashi/hoken/koresha-kimekata.html
//   Long-term care insurance, national average of 6,225 yen a month: https://www.mhlw.go.jp/stf/newpage_40211.html
//   Public pension deduction: https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1600.htm
// Like the pension itself, the premiums stay at today's level.

import { basicDeduction, calcIncomeTax, residentBasicDeduction, spouseDeduction } from "./tax";

const CARE_PREMIUM = 0.6225 * 12;
/** Per person, including the child support levy (0.1351, 0.25%) that started in fiscal 2026 */
const MEDICAL_PER_PERSON = 5.6083 + 0.1351;
const MEDICAL_RATE = 0.1017 + 0.0025;
const MEDICAL_CAP = 85 + 2.1;
/** Up to this total income a spouse is a dependent (同一生計配偶者) */
const DEPENDENT_SPOUSE_INCOME = 62;

export interface Pensioner {
  age: number;
  /** Public and corporate pension */
  pension: number;
  /** Covered without a premium by the company insurance of a partner who still works */
  isDependent?: boolean;
}

/** Income after the public pension deduction (公的年金等控除) for people aged 65 and over */
export function pensionToIncome(pension: number): number {
  if (pension <= 330) return Math.max(0, pension - 110);
  if (pension <= 410) return pension * 0.75 - 27.5;
  if (pension <= 770) return pension * 0.85 - 68.5;
  if (pension <= 1000) return pension * 0.95 - 145.5;
  return pension - 195.5;
}

/** How much of the per-person medical premium the household pays: 30%, 50%, 80% or all of it */
function perPersonShare(household: Pensioner[]): number {
  const income = household.reduce((sum, { pension }) => sum + Math.max(0, pensionToIncome(pension) - 15), 0);
  const earners = household.filter(({ pension }) => pension > 125).length;
  const base = 43 + 10 * Math.max(0, earners - 1);
  if (income <= base) return 0.3;
  if (income <= base + 31 * household.length) return 0.5;
  if (income <= base + 57 * household.length) return 0.8;
  return 1;
}

/** Medical and long-term care insurance of one member of the household */
function premiums({ pension, isDependent }: Pensioner, share: number): number {
  if (isDependent) return CARE_PREMIUM;
  const medical = MEDICAL_PER_PERSON * share + Math.max(0, pensionToIncome(pension) - 43) * MEDICAL_RATE;
  return CARE_PREMIUM + Math.min(medical, MEDICAL_CAP);
}

function tax(person: Pensioner, partner: Pensioner | undefined, socialInsurance: number, year: number): number {
  const income = pensionToIncome(person.pension);
  const partnerIncome = partner ? pensionToIncome(partner.pension) : Infinity;
  const deduction = partner
    ? spouseDeduction(income, partnerIncome, partner.age)
    : { incomeTax: 0, residentTax: 0 };
  const beforeBasic = income - socialInsurance;
  const incomeTax = calcIncomeTax(Math.max(0, beforeBasic - basicDeduction(income, year) - deduction.incomeTax));
  // Exempt up to a total income of 450k yen, or 1.01M yen with a dependent spouse
  const exemptUpTo = partnerIncome <= DEPENDENT_SPOUSE_INCOME ? 101 : 45;
  const residentTaxable = Math.max(0, beforeBasic - residentBasicDeduction(income) - deduction.residentTax);
  return incomeTax + (income <= exemptUpTo ? 0 : residentTaxable * 0.1 + 0.5);
}

/** Tax and premiums taken from each pension, in the order of the input. Everyone must be 65 or over */
export function calcPensionDeductions(household: Pensioner[], year: number): number[] {
  const share = perPersonShare(household);
  // The person with the higher pension takes the spouse deduction
  const main = household.reduce((best, p, i) => (p.pension > household[best].pension ? i : best), 0);
  return household.map((person, i) => {
    const insurance = premiums(person, share);
    const partner = i === main ? household[1 - i] : undefined;
    return Math.min(person.pension, insurance + tax(person, partner, insurance, year));
  });
}
