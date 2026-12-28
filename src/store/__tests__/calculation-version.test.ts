import { describe, expect, it } from "vitest";
import { runSimulation } from "@/lib/simulation/calculator";
import type { SimulationInput } from "@/lib/simulation/types";
import { CALCULATION_VERSION, useSimulationStore } from "../simulationStore";

// One household that uses most of the rules: two earners, three children, a mortgage, NISA and iDeCo,
// a retirement allowance and a corporate pension
const household: SimulationInput = {
  ...(useSimulationStore.getInitialState().input as SimulationInput),
  age: 35,
  hasSpouse: true,
  spouseAge: 33,
  children: [
    { id: "a", birthAge: 32, educationPath: "public" },
    { id: "b", birthAge: 34, educationPath: "mix" },
    { id: "c", birthAge: 37, educationPath: "private" },
  ],
  annualIncome: 800,
  spouseAnnualIncome: 400,
  housingType: "buy",
  purchaseAge: 38,
  retirementAllowance: 1500,
  corporatePensionMonthly: 3,
};

describe("CALCULATION_VERSION", () => {
  it("is bumped whenever the calculation changes, so that stored results are computed again", () => {
    const { finalAssets, retirementAssets } = runSimulation(household, 2026);
    expect({
      version: CALCULATION_VERSION,
      finalAssets: Math.round(finalAssets),
      retirementAssets: Math.round(retirementAssets),
    }).toEqual({ version: 2, finalAssets: 71985, retirementAssets: 24184 });
  });
});
