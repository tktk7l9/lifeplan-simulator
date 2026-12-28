import { householdIncome, type SimulationInput, type MonteCarloResult, type MonteCarloDataPoint } from "./types";
import { runSimulation, SAVINGS_INTEREST_RATE } from "./calculator";

/** Number of simulated futures. The landing page and the README state this number. */
export const MONTE_CARLO_RUNS = 10_000;

/** Seeded generator (mulberry32): the same input always gives the same probability. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Box-Muller transform for normal random variable
function randn(mean: number, std: number, random: () => number): number {
  const u1 = Math.max(1e-10, random());
  const u2 = random();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + std * z;
}

function percentile(sorted: Float64Array, p: number): number {
  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function runMonteCarlo(
  input: SimulationInput,
  runs = MONTE_CARLO_RUNS,
  random: () => number = seededRandom(1),
): MonteCarloResult {
  const baseResult = runSimulation(input);
  const ages = baseResult.yearlyData.map((d) => d.age);
  const age90idx = ages.findIndex((a) => a >= 90);

  // Each year is drawn around the return the main calculation uses for that year.
  // Volatility: σ ≈ expected_return * 2.2, between 5% and 18%
  const sigmaOf = (expectedReturn: number) => Math.min(18, Math.max(5, expectedReturn * 2.2));

  const totalMonthlyInvestment =
    (input.monthlyInvestment ?? 0) +
    (input.nisaAccumulationMonthly ?? 0) +
    (input.nisaGrowthMonthly ?? 0) +
    (input.monthlyIdeco ?? 0) +
    (input.shokiboKigyoMonthly ?? 0) +
    (input.corporateDCMonthly ?? 0);

  // Track assets at each age across all runs
  const assetsByAge = ages.map(() => new Float64Array(runs));

  // Failure = any run where assets reach 0 before age 90
  let failures = 0;

  for (let run = 0; run < runs; run++) {
    let failed = false;

    // Same as the main calculation: the corporate DC balance is added to investment assets
    let savingsAssets = input.currentSavings;
    let investmentAssets = input.currentInvestmentAssets + (input.corporateDCBalance ?? 0);

    for (let i = 0; i < ages.length; i++) {
      const base = baseResult.yearlyData[i];
      // Each run uses the same base simulation but with stochastic annual returns
      const annualReturn = randn(base.investmentReturnRate, sigmaOf(base.investmentReturnRate), random);
      const monthlyReturn = Math.max(-0.05, annualReturn / 100 / 12);

      const isRetired = base.age >= input.retirementAge;

      // Same income/expenses as base simulation
      const totalIncome = householdIncome(base);
      const totalExpense = base.totalExpense;
      const netCashFlow = totalIncome - totalExpense;

      // Investment compounding with random return
      if (!isRetired) {
        for (let m = 0; m < 12; m++) {
          investmentAssets = investmentAssets * (1 + monthlyReturn) + totalMonthlyInvestment;
        }
      } else {
        for (let m = 0; m < 12; m++) {
          investmentAssets = investmentAssets * (1 + monthlyReturn);
        }
      }
      investmentAssets = Math.max(0, investmentAssets);

      savingsAssets = savingsAssets + netCashFlow + base.lumpSum;
      if (!isRetired) savingsAssets -= totalMonthlyInvestment * 12;

      if (savingsAssets < 0 && investmentAssets > 0) {
        const draw = Math.min(-savingsAssets, investmentAssets);
        investmentAssets -= draw;
        savingsAssets += draw;
      }
      if (savingsAssets > 0) savingsAssets += savingsAssets * SAVINGS_INTEREST_RATE;

      const cumulativeAssets = Math.max(0, savingsAssets) + investmentAssets;
      assetsByAge[i][run] = cumulativeAssets;
      if (i <= age90idx && cumulativeAssets <= 0) failed = true;
    }
    if (failed) failures++;
  }

  const dataPoints: MonteCarloDataPoint[] = ages.map((age, i) => {
    const sorted = assetsByAge[i].sort();
    return {
      age,
      p10: Math.round(percentile(sorted, 10)),
      p25: Math.round(percentile(sorted, 25)),
      p50: Math.round(percentile(sorted, 50)),
      p75: Math.round(percentile(sorted, 75)),
      p90: Math.round(percentile(sorted, 90)),
    };
  });

  return {
    dataPoints,
    failureProbability: Math.round((failures / runs) * 100),
    runs,
  };
}
