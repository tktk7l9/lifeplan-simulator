import type { SimulationInput, SimulationResult, YearlyData, ChildInfo } from "./types";
import {
  calcNetIncome,
  calcRetirementAllowanceNet,
  calcTakeHome,
  calcTotalIncome,
  currentYear,
  dependentDeduction,
  isEmployeeType,
  isFreelanceType,
  spouseDeduction,
  toEarnedIncome,
  usableHousingLoanCredit,
  type Deductions,
} from "./tax";
import { calcChildAllowance } from "./childAllowance";
import { calcPensionDeductions, type Pensioner } from "./pensionTakeHome";
import {
  addContributionYear,
  BASIC_PENSION_MONTHLY,
  calcPensionMonthly,
  CAREER_START_AGE,
  contributionsFromRecord,
  estimatePastContributions,
  PENSION_START_AGE,
} from "./pension";

// ── Constants ─────────────────────────────────────────────────────────────
const PROPERTY_TAX_RATE    = 0.008;  // fixed asset tax + city planning tax ≈ 0.8% of the property price per year
const NISA_LIFETIME_CAP    = 1800;   // 10k yen (new NISA lifetime investment cap)
export const SAVINGS_INTEREST_RATE = 0.001; // 0.1% ordinary deposit interest rate
const AFTER_TAX_RATE       = 0.7921; // (1 - 20.315%) after-tax return ratio for a taxable account

// ── Education costs (10k yen/year) ───────────────────────────────────────────
const EDUCATION_COSTS = {
  public:  { nursery: 25, elementary: 32, middle: 53, high: 51, university: 535 / 4 },
  private: { nursery: 53, elementary: 166, middle: 143, high: 104, university: 730 / 4 },
};

// Spending reduction factor for old age (spending declines from the 70s onward)
function getSpendingAgeCoeff(age: number): number {
  if (age >= 80) return 0.65;
  if (age >= 75) return 0.75;
  if (age >= 70) return 0.85;
  return 1.0;
}

function getEducationCost(childAge: number, path: "public" | "private"): number {
  if (childAge >= 3  && childAge <= 5)  return EDUCATION_COSTS[path].nursery;
  if (childAge >= 6  && childAge <= 11) return EDUCATION_COSTS[path].elementary;
  if (childAge >= 12 && childAge <= 14) return EDUCATION_COSTS[path].middle;
  if (childAge >= 15 && childAge <= 17) return EDUCATION_COSTS[path].high;
  if (childAge >= 18 && childAge <= 21) return EDUCATION_COSTS[path].university;
  return 0;
}

function calcChildEducationCost(child: ChildInfo, parentAge: number): number {
  const childAge = parentAge - child.birthAge;
  if (childAge < 0 || childAge > 21) return 0;
  if (child.educationPath === "mix") {
    return (getEducationCost(childAge, "public") + getEducationCost(childAge, "private")) / 2;
  }
  return getEducationCost(childAge, child.educationPath);
}

/** A pensioner under 75 with less than 1.8M yen a year is a dependent of a partner in a company insurance */
function isCoveredByPartner(age: number, pension: number, partnerInCompanyInsurance: boolean): boolean {
  return partnerInCompanyInsurance && age < 75 && pension < 180;
}

// ── Mortgage payment (PMT) ────────────────────────────────────────────────
function calcMonthlyMortgage(principal: number, annualRate: number, periodYears: number): number {
  if (annualRate === 0) return principal / (periodYears * 12);
  const r = annualRate / 100 / 12;
  const n = periodYears * 12;
  return (principal * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
}

// ── Main simulation ───────────────────────────────────────────────────────
// `startYear` is the calendar year of the current age (tests pin it, because the deductions change in 2028)
export function runSimulation(input: SimulationInput, startYear: number = currentYear()): SimulationResult {
  const {
    age, retirementAge, hasSpouse, spouseAge, children,
    employmentType, annualIncome, incomeGrowthRate,
    sideIncomeMonthly, postRetirementIncomeMonthly, postRetirementIncomeUntilAge,
    spouseEmploymentType, spouseAnnualIncome, spouseIncomeGrowthRate,
    spouseCareerBreakStartAge, spouseCareerBreakEndAge, spouseCareerBreakIncomeMonthly,
    monthlyLivingExpense, monthlyRent, housingType,
    purchaseAge, propertyPrice, downPayment, mortgageRate, mortgagePeriod,
    lifeEvents, currentSavings, currentInvestmentAssets,
    monthlyInvestment, investmentReturnRate,
    nisaAccumulationMonthly, nisaGrowthMonthly, nisaReturnRate,
    monthlyIdeco, idecoReturnRate, shokiboKigyoMonthly,
    inflationRate = 1.5,
    spouseRetirementAge: spouseRetirementAgeInput = 0,
    retirementAllowance = 0,
    lifeInsurancePremiumMonthly = 0,
    medicalCostMonthlyAt70 = 0,
    nursingCareStartAge = 0,
    nursingCareCostMonthly = 0,
    corporatePensionMonthly = 0,
    corporateDCBalance = 0,
    corporateDCMonthly = 0,
    officerAnnualIncome = 0,
    officerIncomeGrowthRate = 0,
    useAgeBasedSpendingCurve = true,
    pensionRecord,
  } = input;

  // Freelance / self-employed with officer compensation: employees' pension applies (based on officer compensation)
  const isFreelanceWithOfficer = officerAnnualIncome > 0 && isFreelanceType(employmentType);
  const inEmployeesPension = isEmployeeType(employmentType) || isFreelanceWithOfficer;

  const effectiveSpouseRetirementAge = (spouseRetirementAgeInput > 0)
    ? spouseRetirementAgeInput : retirementAge;
  const inflRate = inflationRate / 100;

  const yearlyData: YearlyData[] = [];

  let savingsAssets    = currentSavings;
  let investmentAssets = currentInvestmentAssets;
  let cumulativeIncome  = 0;
  let cumulativeExpense = 0;
  let assetsDepleted   = false; // true when assets actually run out

  const loanAmount = Math.max(0, propertyPrice - downPayment);
  const monthlyMortgagePayment = (housingType === "buy" && loanAmount > 0)
    ? calcMonthlyMortgage(loanAmount, mortgageRate, mortgagePeriod) : 0;

  // Corporate DC: add to investment assets
  investmentAssets += corporateDCBalance;

  // Total monthly investment (contributions stop after retirement, but it is still used as the denominator for the return calculation)
  const totalMonthlyInvestment = monthlyInvestment + nisaAccumulationMonthly + nisaGrowthMonthly
    + monthlyIdeco + shokiboKigyoMonthly + corporateDCMonthly;
  const nisaMonthlyBase = nisaAccumulationMonthly + nisaGrowthMonthly;

  // New NISA lifetime cap tracker (updated inside the loop)
  let nisaTotalContributed = 0;
  let nisaCapHit = false;

  // Pension contributions: the years before today (from the imported record, or estimated) plus each simulated year.
  // A freelancer who became an officer has an unknown past in the employees' pension, so only the basic part is assumed
  let contributions = pensionRecord
    ? contributionsFromRecord(pensionRecord)
    : estimatePastContributions({
        age, retirementAge, annualIncome, growthRate: incomeGrowthRate,
        inEmployeesPension: isEmployeeType(employmentType), thisYear: startYear,
      });
  let spouseContributions = estimatePastContributions({
    age: spouseAge, retirementAge: effectiveSpouseRetirementAge, annualIncome: spouseAnnualIncome,
    growthRate: spouseIncomeGrowthRate, inEmployeesPension: isEmployeeType(spouseEmploymentType),
    thisYear: startYear,
  });
  // A homemaker is a category 3 insured person until retirement age: basic pension only
  const homemakerPensionMonthly =
    BASIC_PENSION_MONTHLY * (Math.min(Math.max(effectiveSpouseRetirementAge - 20, 0), 40) / 40);
  const calcSpousePensionMonthly = () =>
    spouseEmploymentType === "homemaker" ? homemakerPensionMonthly : calcPensionMonthly(spouseContributions);

  for (let currentAge = age; currentAge <= 100; currentAge++) {
    const yearsElapsed = currentAge - age;
    const year = startYear + yearsElapsed;
    const isRetired = currentAge >= retirementAge;
    const spouseCurrentAge = hasSpouse ? spouseAge + yearsElapsed : null;
    const isSpouseRetired = (hasSpouse && spouseCurrentAge !== null)
      ? spouseCurrentAge >= effectiveSpouseRetirementAge : true;

    // ── Spouse's gross income (needed for the spouse deduction too) ─────
    const inCareerBreak = spouseCurrentAge !== null
      && spouseCareerBreakStartAge > 0
      && spouseCurrentAge >= spouseCareerBreakStartAge
      && spouseCurrentAge <= spouseCareerBreakEndAge;
    const spouseWorks = hasSpouse && !isSpouseRetired && spouseEmploymentType !== "homemaker";
    const spouseGross = !spouseWorks
      ? 0
      : inCareerBreak
        ? spouseCareerBreakIncomeMonthly * 12
        : spouseAnnualIncome * Math.pow(1 + spouseIncomeGrowthRate / 100, yearsElapsed);
    const spouseTaxType = inCareerBreak ? "part_time" : spouseEmploymentType;

    // ── User's income ─────────────────────────────────────────────
    let income = 0;
    if (!isRetired) {
      const grossPrimary = annualIncome * Math.pow(1 + incomeGrowthRate / 100, yearsElapsed);
      const officerGross = isFreelanceWithOfficer
        ? officerAnnualIncome * Math.pow(1 + officerIncomeGrowthRate / 100, yearsElapsed) : 0;
      // Salary, side income and officer compensation are taxed together
      const earned = toEarnedIncome(
        { main: grossPrimary, side: sideIncomeMonthly * 12, officer: officerGross }, employmentType,
      );

      const deductions: Deductions = { incomeTax: 0, residentTax: 0 };
      const addDeduction = (d: Deductions) => {
        deductions.incomeTax += d.incomeTax;
        deductions.residentTax += d.residentTax;
      };
      if (hasSpouse && spouseCurrentAge !== null) {
        const spouseTotalIncome = calcTotalIncome(toEarnedIncome({ main: spouseGross }, spouseTaxType), year);
        addDeduction(spouseDeduction(calcTotalIncome(earned, year), spouseTotalIncome, spouseCurrentAge));
      }
      for (const child of children) addDeduction(dependentDeduction(currentAge - child.birthAge));
      // Small Business Mutual Aid: the whole contribution is deductible for self-employed / freelancers
      if (isFreelanceType(employmentType)) {
        addDeduction({ incomeTax: shokiboKigyoMonthly * 12, residentTax: shokiboKigyoMonthly * 12 });
      }

      const takeHome = calcTakeHome(earned, { age: currentAge, year, idecoMonthly: monthlyIdeco, deductions });
      income += takeHome.net;

      // Housing loan tax credit (balance × 0.7%, up to 210k yen/year, for 13 years after purchase)
      const loanAge = currentAge - purchaseAge;
      if (housingType === "buy" && loanAmount > 0 && loanAge >= 0 && loanAge < 13) {
        const remainingRatio = Math.max(0, 1 - loanAge / mortgagePeriod);
        income += usableHousingLoanCredit(Math.min(21, loanAmount * remainingRatio * 0.007), takeHome);
      }

      contributions = addContributionYear(
        contributions, currentAge, isFreelanceWithOfficer ? officerGross : grossPrimary, inEmployeesPension, year,
      );
    }

    // Post-retirement income (work + pension)
    let pensionEstimate: number | undefined;
    const pensioners: Pensioner[] = [];
    if (isRetired) {
      if (postRetirementIncomeMonthly > 0 && currentAge <= postRetirementIncomeUntilAge) {
        income += calcNetIncome(postRetirementIncomeMonthly * 12, "part_time", currentAge, 0, undefined, year);
      }
      // Public pension from 65, corporate pension / defined benefit pension from retirement.
      // Tax and insurance premiums are taken off below from 65; a corporate pension before that stays at face value
      const publicPension = currentAge >= PENSION_START_AGE ? calcPensionMonthly(contributions) * 12 : 0;
      const pension = publicPension + corporatePensionMonthly * 12;
      if (pension > 0) pensionEstimate = pension;
      income += pension;
      if (currentAge >= PENSION_START_AGE) {
        pensioners.push({
          age: currentAge, pension,
          isDependent: isCoveredByPartner(currentAge, pension, spouseWorks && isEmployeeType(spouseEmploymentType)),
        });
      }
    }

    // Retirement allowance (lump sum in the retirement year) and down payment go straight to savings
    let lumpSum = 0;
    if (currentAge === retirementAge && retirementAllowance > 0) {
      lumpSum += calcRetirementAllowanceNet(retirementAllowance, Math.max(1, retirementAge - CAREER_START_AGE));
    }

    // ── Spouse's income ───────────────────────────────────────────
    let spouseIncome = 0;
    if (spouseWorks) {
      spouseIncome = calcNetIncome(spouseGross, spouseTaxType, spouseCurrentAge!, 0, undefined, year);
      // A career break still counts for the basic pension
      spouseContributions = addContributionYear(
        spouseContributions, spouseCurrentAge!, spouseGross,
        !inCareerBreak && isEmployeeType(spouseEmploymentType), year,
      );
    } else if (hasSpouse && isSpouseRetired && spouseCurrentAge! >= PENSION_START_AGE) {
      spouseIncome = calcSpousePensionMonthly() * 12;
      pensioners.push({
        age: spouseCurrentAge!, pension: spouseIncome,
        isDependent: isCoveredByPartner(spouseCurrentAge!, spouseIncome, !isRetired && inEmployeesPension),
      });
    }

    // Tax, medical and long-term care insurance on the pensions
    const pensionDeductions = calcPensionDeductions(pensioners, year);
    const pensionDeduction = pensionDeductions.reduce((sum, d) => sum + d, 0);
    if (isRetired && currentAge >= PENSION_START_AGE) income -= pensionDeductions[0];
    if (hasSpouse && isSpouseRetired && spouseCurrentAge! >= PENSION_START_AGE) {
      spouseIncome -= pensionDeductions[pensionDeductions.length - 1];
    }

    // ── NISA cap check and dynamically blended return ─────────────────────
    const nisaMonthlyEffective = (!isRetired && nisaMonthlyBase > 0)
      ? Math.min(nisaMonthlyBase, Math.max(0, NISA_LIFETIME_CAP - nisaTotalContributed) / 12)
      : 0;
    const nisaExcessMonthly = Math.max(0, nisaMonthlyBase - nisaMonthlyEffective);
    if (!isRetired && nisaMonthlyBase > 0) {
      nisaTotalContributed += nisaMonthlyEffective * 12;
      if (nisaExcessMonthly > 0 && !nisaCapHit) nisaCapHit = true;
    }
    const effectiveBlendedRate = (!isRetired && totalMonthlyInvestment > 0)
      ? (monthlyInvestment * investmentReturnRate
        + nisaMonthlyEffective * nisaReturnRate
        + nisaExcessMonthly * nisaReturnRate * AFTER_TAX_RATE
        + monthlyIdeco * idecoReturnRate
        + shokiboKigyoMonthly * 1.0
        + corporateDCMonthly * idecoReturnRate) / totalMonthlyInvestment
      : investmentReturnRate;
    const effectiveMonthlyReturn = effectiveBlendedRate / 100 / 12;

    // ── Expenses ───────────────────────────────────────────────────
    // Living expenses (grow each year with inflation; the old-age spending factor applies later)
    const ageCoeff = useAgeBasedSpendingCurve ? getSpendingAgeCoeff(currentAge) : 1.0;
    const livingExpense = monthlyLivingExpense * 12 * Math.pow(1 + inflRate, yearsElapsed) * ageCoeff;

    // Housing cost
    let housingCost = 0;
    if (housingType === "rent") {
      // Rent also tracks inflation
      housingCost = monthlyRent * 12 * Math.pow(1 + inflRate, yearsElapsed);
    } else if (housingType === "buy") {
      if (currentAge >= purchaseAge) {
        const loanAge = currentAge - purchaseAge;
        housingCost = loanAge < mortgagePeriod
          ? monthlyMortgagePayment * 12
          : 30; // after the loan is paid off: repairs and upkeep 300k yen/year
        housingCost += propertyPrice * PROPERTY_TAX_RATE; // fixed asset tax
        if (currentAge === purchaseAge) lumpSum -= downPayment;
      } else {
        // Renting until the purchase
        housingCost = monthlyRent * 12 * Math.pow(1 + inflRate, yearsElapsed);
      }
    } else {
      // Owned home: upkeep + fixed asset tax
      housingCost = 30 + propertyPrice * PROPERTY_TAX_RATE;
    }

    // Education costs
    let educationCost = 0;
    for (const child of children) educationCost += calcChildEducationCost(child, currentAge);

    // Life events
    let lifeEventCost = 0;
    for (const event of lifeEvents) {
      if (event.age === currentAge) lifeEventCost += event.cost;
    }

    // Life insurance premiums (before retirement only)
    const insuranceCost = (!isRetired && lifeInsurancePremiumMonthly > 0)
      ? lifeInsurancePremiumMonthly * 12 : 0;

    // Medical and nursing care costs (age 70 and over)
    let medicalCost = 0;
    if (currentAge >= 70 && medicalCostMonthlyAt70 > 0) {
      medicalCost += medicalCostMonthlyAt70 * 12 * Math.pow(1 + inflRate, currentAge - 70);
    }
    if (nursingCareStartAge > 0 && currentAge >= nursingCareStartAge && nursingCareCostMonthly > 0) {
      medicalCost += nursingCareCostMonthly * 12 * Math.pow(1 + inflRate, currentAge - nursingCareStartAge);
    }

    const totalExpense = livingExpense + housingCost + educationCost + lifeEventCost + insuranceCost + medicalCost;
    const childAllowance = calcChildAllowance(children.map((child) => currentAge - child.birthAge));
    const totalIncome  = income + spouseIncome + childAllowance;
    const netCashFlow  = totalIncome - totalExpense;

    // ── Investment assets (monthly compounding, continues after retirement) ─────────────────────
    let yearInvestment = investmentAssets;
    if (!isRetired) {
      for (let m = 0; m < 12; m++) {
        yearInvestment = yearInvestment * (1 + effectiveMonthlyReturn) + totalMonthlyInvestment;
      }
    } else {
      for (let m = 0; m < 12; m++) {
        yearInvestment = yearInvestment * (1 + effectiveMonthlyReturn);
      }
    }
    investmentAssets = Math.max(0, yearInvestment);

    // ── Savings update ───────────────────────────────────────────────
    savingsAssets = savingsAssets + netCashFlow + lumpSum;
    if (!isRetired) savingsAssets -= totalMonthlyInvestment * 12;

    // If savings go negative, cover them from investments
    if (savingsAssets < 0 && investmentAssets > 0) {
      const draw = Math.min(-savingsAssets, investmentAssets);
      investmentAssets -= draw;
      savingsAssets    += draw;
    }

    // Asset depletion check: savings negative and investment assets at zero means effectively broke
    if (savingsAssets < 0 && investmentAssets === 0) assetsDepleted = true;

    // Ordinary deposit interest (0.1%/year)
    if (savingsAssets > 0) savingsAssets += savingsAssets * SAVINGS_INTEREST_RATE;

    // Actual total assets (negative values kept as-is so the chart shows depletion)
    const cumulativeAssets = savingsAssets + investmentAssets;
    cumulativeIncome  += totalIncome;
    cumulativeExpense += totalExpense;

    // Home value: land (60%) keeps its value, building (40%) depreciates with age (2%/year)
    let propertyValue: number | undefined;
    if (housingType === "own" || (housingType === "buy" && currentAge >= purchaseAge)) {
      const buildingAge = housingType === "buy"
        ? currentAge - purchaseAge
        : yearsElapsed;
      const landValue    = propertyPrice * 0.60;
      const buildingValue = propertyPrice * 0.40 * Math.pow(0.98, buildingAge);
      propertyValue = landValue + buildingValue;
    }

    yearlyData.push({
      year, age: currentAge, income, spouseIncome, childAllowance,
      livingExpense, housingCost, educationCost, lifeEventCost, medicalCost, insuranceCost,
      totalExpense, netCashFlow,
      cumulativeAssets,                          // actual total assets, including negative values
      investmentAssets: Math.max(0, investmentAssets),
      savingsAssets: Math.max(0, savingsAssets), // for display (floored at 0)
      propertyValue, pensionEstimate, pensionDeduction,
      lumpSum, investmentReturnRate: effectiveBlendedRate,
    });
  }

  const retirementData = yearlyData.find((d) => d.age === retirementAge);
  const retirementAssets = retirementData?.cumulativeAssets ?? 0;
  const finalData = yearlyData[yearlyData.length - 1];
  const finalAssets = finalData?.cumulativeAssets ?? 0;

  const pensionMonthly = calcPensionMonthly(contributions);
  const finalSpousePensionMonthly = hasSpouse ? calcSpousePensionMonthly() : 0;
  const householdPensionMonthly = pensionMonthly + finalSpousePensionMonthly;

  // ── Diagnostic notes ────────────────────────────────────────────────
  const notes: string[] = [];
  notes.push("収入は所得税・住民税・社会保険料控除後の手取りでシミュレーションしています（2026年の制度に基づく概算）。");
  notes.push(pensionRecord
    ? "公的年金は、読み込んだねんきんネットの加入記録に今後の加入分を足して計算しています。"
    : "公的年金の過去の加入分は、20歳から国民年金、会社員・公務員は22歳から厚生年金に加入し、収入は昇給率でさかのぼって推計しています。");
  notes.push("65歳からの年金は、所得税・住民税と、全国平均で見積もった医療・介護の保険料を引いた手取りで計算しています。");
  if (retirementAge < PENSION_START_AGE) {
    notes.push("退職から65歳までの国民健康保険と国民年金の保険料は含めていません。退職の翌年は前の年の収入をもとに計算されるため、高くなることがあります。");
  }
  if (retirementAssets < 0)   notes.push("退職時点で資産がマイナスになる見込みです。早期の対策が必要です。");
  if (finalAssets < 0)         notes.push("100歳時点で資産が枯渇する見込みです。");
  if (householdPensionMonthly < 15) notes.push(`世帯年金が月${householdPensionMonthly.toFixed(1)}万円と少ない見込みです。追加の貯蓄・投資を検討してください。`);
  if (yearlyData.some((d) => d.childAllowance)) notes.push("児童手当は2026年の制度（所得制限なし、高校生の年代まで、第3子以降は月3万円）で収入に含めています。");
  if (totalMonthlyInvestment === 0) notes.push("投資を行っていません。NISAやiDeCoの活用を検討してください。");
  if (housingType === "buy")   notes.push(`固定資産税として年間約${Math.round(propertyPrice * PROPERTY_TAX_RATE)}万円を費用計上しています。`);
  if (inflationRate >= 2.5)    notes.push(`物価上昇率${inflationRate}%は高め設定です。保守的なシナリオとして参考にしてください。`);
  if (nisaCapHit) notes.push("NISA生涯投資枠(1800万円)に達したため、超過分は課税口座(税引後リターン)での運用として計算しています。");
  if (monthlyInvestment > 0 || nisaCapHit) {
    // https://www.mhlw.go.jp/content/12401000/001759824.pdf
    notes.push("75歳以上の医療保険料には、特定口座の配当や売却益も数えられるようになります（2026年5月に成立、厚生労働省の案では2029年8月から。NISAは対象外）。この計算には含めていません。");
  }
  if (finalAssets > retirementAssets * 5 && retirementAssets > 0) {
    notes.push("100歳時点の資産が退職時の5倍を超えています。運用リターンの前提が高すぎる可能性があります。実質リターン(インフレ控除後)でのご確認をお勧めします。");
  }
  if (!useAgeBasedSpendingCurve) {
    notes.push("年齢別支出カーブはOFFです。70代以降も現役期と同水準の生活費で計算しています（保守的）。");
  }

  return {
    yearlyData, retirementAssets, finalAssets,
    // "Safe" only if assets never ran out during the simulation period
    isRetirementSafe: !assetsDepleted && finalAssets >= 0,
    pensionMonthly, spousePensionMonthly: finalSpousePensionMonthly,
    totalIncome: cumulativeIncome, totalExpense: cumulativeExpense, notes,
  };
}
