// Income tax, resident tax and social insurance. Amounts are in 10k yen per year.
//
// Rules of 2026 (令和8年分 / 令和8年度), checked on 2026-12-22:
//   Basic deduction and employment income deduction: https://www.nta.go.jp/publication/pamph/gensen/2026kaisei.pdf
//     and https://www.mof.go.jp/tax_policy/tax_reform/outline/fy2026/08taikou_01.htm
//   Health insurance (協会けんぽ average 9.9%, long-term care 1.62%): https://www.kyoukaikenpo.or.jp/about/business/insurance_rate/rate_prefectures/r08/index.html
//   Employment insurance: https://www.mhlw.go.jp/content/001692566.pdf
//   National Pension premium: https://www.nenkin.go.jp/service/kokunen/hokenryo/hokenryo.html
//     and, for 2027, https://www.nenkin.go.jp/service/kokunen/hokenryo/zenno.html
//   National Health Insurance cap: https://www.mhlw.go.jp/content/12401000/001768124.pdf
//   Employees' pension cap, raised in September of 2027, 2028 and 2029: https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000147284_00024.html
// Later years use the same rules, except where the law already sets another amount.

/** Deductions from income other than the basic, employment, social insurance and iDeCo ones */
export interface Deductions {
  incomeTax: number;
  /** Resident tax has smaller spouse and dependent deductions */
  residentTax: number;
}

/** Who collects the insurance premiums: the employer's plan, the municipality, or neither (short part-time) */
type Insurance = "employee" | "officer" | "national" | "part_time";

export interface EarnedIncome {
  /** Salary or officer compensation */
  salary: number;
  /** Freelance or side business income */
  business: number;
  insurance: Insurance;
  /** 650k yen special deduction for blue-return filers */
  blueReturn: boolean;
}

export interface NetIncome {
  net: number;
  incomeTax: number;
  /** Taxable income for the income tax */
  taxableIncome: number;
}

/**
 * With e-Tax. From the 2027 tax year it is 75 for filers who also keep "excellent" electronic books or
 * seamless digital records, which is not assumed: https://www.nta.go.jp/taxes/shiraberu/shinkoku/kojin_jigyo/0026007-003_02.pdf
 */
const BLUE_RETURN_DEDUCTION = 65;

const HEALTH_RATE = 0.0495 + 0.00115; // employee's half of 9.9% + 0.23% (child support levy)
const LONG_TERM_CARE_RATE = 0.0081; // employee's half of 1.62%, from age 40
const EMPLOYEES_PENSION_RATE = 0.0915;
const EMPLOYMENT_INSURANCE_RATE = 0.005;
/** Cap on the standard monthly remuneration of the health insurance, as a yearly amount */
const HEALTH_REMUNERATION_CAP = 139 * 12;
/** The same cap of the employees' pension per month: the new amount applies from September of its year */
const PENSION_REMUNERATION_CAPS: { fromYear: number; monthly: number }[] = [
  { fromYear: 2029, monthly: 75 },
  { fromYear: 2028, monthly: 71 },
  { fromYear: 2027, monthly: 68 },
];
const PENSION_REMUNERATION_CAP_2026 = 65;

const NATIONAL_HEALTH_RATE = 0.08; // rough estimate, it differs by municipality
const NATIONAL_HEALTH_CAP = { under40: 96, from40: 113 };
/** National Pension premium per month: 17,920 yen in fiscal 2026, 18,290 yen from April 2027 */
const NATIONAL_PENSION_PREMIUM = { fiscal2026: 1.792, fiscal2027: 1.829 };

/** iDeCo takes contributions up to this age (60 until November 2026): https://www.mhlw.go.jp/content/10600000/001773795.pdf */
const IDECO_AGE_LIMIT = 70;

const INCOME_TAX_BANDS: [number, number][] = [
  [195, 0.05], [330, 0.10], [695, 0.20], [900, 0.23], [1800, 0.33], [4000, 0.40], [Infinity, 0.45],
];

export function currentYear(): number {
  return new Date().getFullYear();
}

/** Yearly cap on the remuneration that counts for the employees' pension (premiums and benefits) */
export function pensionRemunerationCap(year: number): number {
  const capAtYearEnd = (y: number) =>
    PENSION_REMUNERATION_CAPS.find(({ fromYear }) => y >= fromYear)?.monthly ?? PENSION_REMUNERATION_CAP_2026;
  return capAtYearEnd(year - 1) * 8 + capAtYearEnd(year) * 4;
}

/** Yearly National Pension premium; the amount changes in April */
function nationalPensionPremium(year: number): number {
  const { fiscal2026, fiscal2027 } = NATIONAL_PENSION_PREMIUM;
  if (year <= 2026) return fiscal2026 * 12;
  return year === 2027 ? fiscal2026 * 3 + fiscal2027 * 9 : fiscal2027 * 12;
}

/** Progressive income tax including the 2.1% special income tax for reconstruction */
export function calcIncomeTax(taxableIncome: number): number {
  let tax = 0;
  let prev = 0;
  for (const [cap, rate] of INCOME_TAX_BANDS) {
    if (taxableIncome <= prev) break;
    tax += (Math.min(taxableIncome, cap) - prev) * rate;
    prev = cap;
  }
  return tax * 1.021;
}

/** Employment income deduction (給与所得控除). The minimum is 740k yen in 2026 and 2027, then 690k yen */
export function employmentIncomeDeduction(salary: number, year: number): number {
  const minimum = year <= 2027 ? 74 : 69;
  if (salary <= 360) return Math.min(salary, Math.max(minimum, salary * 0.30 + 8));
  if (salary <= 660) return salary * 0.20 + 44;
  if (salary <= 850) return salary * 0.10 + 110;
  return 195;
}

/** Basic deduction (基礎控除) of the income tax by total income (合計所得金額) */
export function basicDeduction(totalIncome: number, year: number): number {
  if (totalIncome > 2500) return 0;
  if (totalIncome > 2450) return 16;
  if (totalIncome > 2400) return 32;
  if (totalIncome > 2350) return 48;
  if (year <= 2027) return 62 + (totalIncome <= 489 ? 42 : totalIncome <= 655 ? 5 : 0);
  return 62 + (totalIncome <= 132 ? 37 : 0);
}

export function residentBasicDeduction(totalIncome: number): number {
  if (totalIncome > 2500) return 0;
  if (totalIncome > 2450) return 15;
  if (totalIncome > 2400) return 29;
  return 43;
}

/** Total income (合計所得金額): what is left of salary and business income after their own deductions */
export function calcTotalIncome({ salary, business, blueReturn }: EarnedIncome, year: number): number {
  return (
    Math.max(0, salary - employmentIncomeDeduction(salary, year)) +
    Math.max(0, business - (blueReturn ? BLUE_RETURN_DEDUCTION : 0))
  );
}

// Spouse special deduction (配偶者特別控除): [spouse's total income up to, deduction]
const SPOUSE_SPECIAL_DEDUCTION: [number, number][] = [
  [95, 38], [100, 36], [105, 31], [110, 26], [115, 21], [120, 16], [125, 11], [130, 6], [133, 3],
];

/** Spouse deduction (配偶者控除) or spouse special deduction; none when the taxpayer's total income is over 10M yen */
export function spouseDeduction(taxpayerIncome: number, spouseIncome: number, spouseAge: number): Deductions {
  const share = taxpayerIncome <= 900 ? 1 : taxpayerIncome <= 950 ? 2 / 3 : taxpayerIncome <= 1000 ? 1 / 3 : 0;
  let base: Deductions;
  if (spouseIncome <= 62) {
    base = spouseAge >= 70 ? { incomeTax: 48, residentTax: 38 } : { incomeTax: 38, residentTax: 33 };
  } else {
    const amount = SPOUSE_SPECIAL_DEDUCTION.find(([cap]) => spouseIncome <= cap)?.[1] ?? 0;
    base = { incomeTax: amount, residentTax: Math.min(33, amount) };
  }
  return { incomeTax: Math.ceil(base.incomeTax * share), residentTax: Math.ceil(base.residentTax * share) };
}

/** Dependent deduction (扶養控除) for one child; children up to 15 get the child allowance instead */
export function dependentDeduction(childAge: number): Deductions {
  if (childAge >= 19 && childAge <= 22) return { incomeTax: 63, residentTax: 45 };
  if (childAge >= 16 && childAge <= 18) return { incomeTax: 38, residentTax: 33 };
  return { incomeTax: 0, residentTax: 0 };
}

/** The insured person's share of the premiums */
export function calcSocialInsurance({ salary, business, insurance }: EarnedIncome, age: number, year: number): number {
  const total = salary + business;
  if (insurance === "part_time") return total * 0.05; // simplified
  if (insurance === "national") {
    const cap = age >= 40 ? NATIONAL_HEALTH_CAP.from40 : NATIONAL_HEALTH_CAP.under40;
    const health = Math.min(total * NATIONAL_HEALTH_RATE, cap);
    const pension = age < 60 ? nationalPensionPremium(year) : 0;
    return Math.min(health + pension, total * 0.28);
  }
  // The company plan covers a business on the side too: premiums depend on the salary only
  const healthRate = HEALTH_RATE + (age >= 40 ? LONG_TERM_CARE_RATE : 0);
  return (
    Math.min(salary, HEALTH_REMUNERATION_CAP) * healthRate +
    (age < 70 ? Math.min(salary, pensionRemunerationCap(year)) * EMPLOYEES_PENSION_RATE : 0) +
    (insurance === "employee" ? salary * EMPLOYMENT_INSURANCE_RATE : 0)
  );
}

/** Take-home pay after income tax, resident tax and social insurance */
export function calcTakeHome(
  earned: EarnedIncome,
  { age, year, idecoMonthly, deductions }: { age: number; year: number; idecoMonthly: number; deductions: Deductions },
): NetIncome {
  const gross = earned.salary + earned.business;
  if (gross <= 0) return { net: 0, incomeTax: 0, taxableIncome: 0 };

  const socialInsurance = calcSocialInsurance(earned, age, year);
  const totalIncome = calcTotalIncome(earned, year);
  const ideco = age < IDECO_AGE_LIMIT ? idecoMonthly * 12 : 0;
  const beforeBasic = totalIncome - socialInsurance - ideco;

  const taxableIncome = Math.max(0, beforeBasic - basicDeduction(totalIncome, year) - deductions.incomeTax);
  const incomeTax = calcIncomeTax(taxableIncome);

  // 10% of the taxable income + a per-capita levy of about 5,000 yen; exempt up to 450k yen of total income
  const residentTaxable = Math.max(0, beforeBasic - residentBasicDeduction(totalIncome) - deductions.residentTax);
  const residentTax = totalIncome <= 45 ? 0 : residentTaxable * 0.10 + 0.5;

  return { net: Math.max(0, gross - socialInsurance - incomeTax - residentTax), incomeTax, taxableIncome };
}

const EMPLOYEE_TYPES = new Set(["employee", "civil_servant", "employee_freelance"]);
const FREELANCE_TYPES = new Set(["self_employed", "freelance"]);

export const isEmployeeType = (type: string): boolean => EMPLOYEE_TYPES.has(type);
export const isFreelanceType = (type: string): boolean => FREELANCE_TYPES.has(type);

/** Splits what a person earns into salary and business income by employment type */
export function toEarnedIncome(
  { main, side = 0, officer = 0 }: { main: number; side?: number; officer?: number },
  employmentType: string,
): EarnedIncome {
  if (isFreelanceType(employmentType)) {
    return { salary: officer, business: main + side, insurance: officer > 0 ? "officer" : "national", blueReturn: true };
  }
  return {
    salary: main,
    business: side,
    insurance: isEmployeeType(employmentType) ? "employee" : "part_time",
    blueReturn: employmentType === "employee_freelance",
  };
}

const NO_DEDUCTIONS: Deductions = { incomeTax: 0, residentTax: 0 };

/** Take-home pay of one income by employment type */
export function calcNetIncome(
  grossAnnual: number,
  employmentType: string,
  age: number,
  idecoMonthly: number = 0,
  deductions: Deductions = NO_DEDUCTIONS,
  year: number = currentYear(),
): number {
  if (employmentType === "homemaker" || grossAnnual <= 0) return 0;
  return calcTakeHome(toEarnedIncome({ main: grossAnnual }, employmentType), { age, year, idecoMonthly, deductions }).net;
}

/**
 * Take-home pay of a freelancer who is also a company officer: the company's insurance applies to the
 * officer compensation, and both incomes are taxed together.
 */
export function calcFreelanceOfficerNetIncome(
  businessIncome: number,
  officerIncome: number,
  age: number,
  idecoMonthly: number = 0,
  deductions: Deductions = NO_DEDUCTIONS,
  year: number = currentYear(),
): number {
  const earned = toEarnedIncome({ main: businessIncome, officer: officerIncome }, "freelance");
  return calcTakeHome(earned, { age, year, idecoMonthly, deductions }).net;
}

/** Take-home retirement allowance after the retirement income deduction (half of the rest is taxed) */
export function calcRetirementAllowanceNet(allowance: number, serviceYears: number): number {
  if (allowance <= 0) return 0;
  const deduction = serviceYears <= 20 ? Math.max(80, 40 * serviceYears) : 800 + 70 * (serviceYears - 20);
  const taxable = Math.max(0, (allowance - deduction) * 0.5);
  return allowance - calcIncomeTax(taxable) - taxable * 0.10;
}

/**
 * Housing loan tax credit actually received: the income tax first, then the resident tax
 * up to 5% of the taxable income (97,500 yen at most).
 */
export function usableHousingLoanCredit(credit: number, { incomeTax, taxableIncome }: NetIncome): number {
  return Math.min(credit, incomeTax + Math.min(9.75, taxableIncome * 0.05));
}
