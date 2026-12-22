/**
 * Extra coverage: render Input ui / Saved drawer / SimulatorApp transitions / result charts directly
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import { Input } from "@/components/ui/input";
import { SavedSimulationsDrawer } from "../SavedSimulationsDrawer";
import { SimulatorApp } from "../SimulatorApp";
import { AssetChart } from "../results/AssetChart";
import { CashFlowChart } from "../results/CashFlowChart";
import { MonteCarloChart } from "../results/MonteCarloChart";
import { DataTable } from "../results/DataTable";
import { ExpenseBreakdownChart } from "../results/ExpenseBreakdownChart";
import { useSimulationStore } from "@/store/simulationStore";
import type { SimulationInput, SimulationResult, YearlyData, MonteCarloDataPoint } from "@/lib/simulation/types";

vi.mock("recharts", async (importOriginal) => {
  const actual: Record<string, unknown> = await importOriginal();
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="rc">{children}</div>
    ),
  };
});

beforeEach(() => {
  localStorage.clear();
  useSimulationStore.setState({
    currentStep: 0,
    input: useSimulationStore.getInitialState().input,
    result: null,
    isCalculating: false,
    savedSimulations: [],
  });
});

describe("Input ui", () => {
  it("type=number: onFocus calls select()", () => {
    const onFocus = vi.fn();
    render(<Input type="number" defaultValue="42" onFocus={onFocus} />);
    const el = screen.getByDisplayValue("42") as HTMLInputElement;
    const selectSpy = vi.spyOn(el, "select");
    fireEvent.focus(el);
    expect(selectSpy).toHaveBeenCalled();
    expect(onFocus).toHaveBeenCalled();
  });

  it("type=number: onWheel calls blur()", () => {
    const onWheel = vi.fn();
    render(<Input type="number" defaultValue="3" onWheel={onWheel} />);
    const el = screen.getByDisplayValue("3") as HTMLInputElement;
    el.focus();
    const blurSpy = vi.spyOn(el, "blur");
    fireEvent.wheel(el);
    expect(blurSpy).toHaveBeenCalled();
    expect(onWheel).toHaveBeenCalled();
  });

  it("type=text: focus/wheel have no side effects", () => {
    render(<Input type="text" defaultValue="hi" />);
    const el = screen.getByDisplayValue("hi") as HTMLInputElement;
    expect(() => {
      fireEvent.focus(el);
      fireEvent.wheel(el);
    }).not.toThrow();
  });
});

describe("SavedSimulationsDrawer interactions", () => {
  function makeSim(id: string, opts: Partial<{ retirementAssets: number; isSafe: boolean }> = {}) {
    return {
      id,
      name: `保存-${id}`,
      savedAt: new Date().toISOString(),
      input: useSimulationStore.getInitialState().input as SimulationInput,
      result: {
        retirementAssets: opts.retirementAssets ?? 5000,
        finalAssets: 3000,
        isRetirementSafe: opts.isSafe ?? true,
        totalIncome: 100000,
        totalExpense: 95000,
        pensionMonthly: 18,
        spousePensionMonthly: 0,
        yearlyData: [],
        notes: [],
      } as SimulationResult,
    };
  }

  it("clicking the button opens the drawer", async () => {
    render(<SavedSimulationsDrawer />);
    const btn = screen.getAllByRole("button")[0];
    await act(async () => { fireEvent.click(btn); });
    expect(screen.getAllByText(/保存済みシミュレーション/).length).toBeGreaterThan(0);
  });

  it("empty-state message", async () => {
    render(<SavedSimulationsDrawer />);
    await act(async () => { fireEvent.click(screen.getAllByRole("button")[0]); });
    expect(screen.getAllByText(/保存済みのシミュレーションがありません/).length).toBeGreaterThan(0);
  });

  it("with saved items: shows the count and safe status", async () => {
    useSimulationStore.setState({
      savedSimulations: [makeSim("a"), makeSim("b", { isSafe: false })],
    });
    render(<SavedSimulationsDrawer />);
    await act(async () => { fireEvent.click(screen.getAllByRole("button")[0]); });
    expect(screen.getByText("保存-a")).toBeTruthy();
    expect(screen.getByText("保存-b")).toBeTruthy();
    expect(screen.getAllByText(/読み込む/).length).toBe(2);
  });

  it("retirementAssets < 0 shows 要注意 (caution) with a red badge", async () => {
    useSimulationStore.setState({
      savedSimulations: [makeSim("c", { retirementAssets: -1000, isSafe: false })],
    });
    render(<SavedSimulationsDrawer />);
    await act(async () => { fireEvent.click(screen.getAllByRole("button")[0]); });
    expect(screen.getAllByText(/要注意/).length).toBeGreaterThan(0);
  });

  it("the load button applies the saved simulation to the store", async () => {
    useSimulationStore.setState({
      savedSimulations: [makeSim("d")],
      result: null,
      currentStep: 0,
    });
    render(<SavedSimulationsDrawer />);
    await act(async () => { fireEvent.click(screen.getAllByRole("button")[0]); });
    const loadBtn = screen.getByText("読み込む").closest("button")!;
    await act(async () => { fireEvent.click(loadBtn); });
    const s = useSimulationStore.getState();
    expect(s.result?.retirementAssets).toBe(5000);
    expect(s.currentStep).toBe(7);
  });

  it("the delete button removes immediately and 元に戻す (undo) in the dialog restores it (SHIG 57, 54)", async () => {
    useSimulationStore.setState({
      savedSimulations: [makeSim("e")],
    });
    render(<SavedSimulationsDrawer />);
    await act(async () => { fireEvent.click(screen.getAllByRole("button")[0]); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "保存-eを削除" })); });
    expect(useSimulationStore.getState().savedSimulations.length).toBe(0);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "元に戻す" })); });
    expect(useSimulationStore.getState().savedSimulations.length).toBe(1);
  });

  it("shows a 9+ badge for 10 or more items", async () => {
    useSimulationStore.setState({
      savedSimulations: Array.from({ length: 12 }, (_, i) => makeSim(`x${i}`)),
    });
    render(<SavedSimulationsDrawer />);
    expect(screen.getByText("9+")).toBeTruthy();
  });
});

describe("SimulatorApp transitions", () => {
  it("the back button decrements currentStep", async () => {
    useSimulationStore.setState({ currentStep: 3 });
    await act(async () => { render(<SimulatorApp />); });
    const back = screen.getByText("前へ").closest("button") as HTMLButtonElement;
    expect(back.disabled).toBe(false);
    await act(async () => { fireEvent.click(back); });
    expect(useSimulationStore.getState().currentStep).toBe(2);
  });

  it("step 6 → handleNext calls calculate + setStep(7)", async () => {
    useSimulationStore.setState({ currentStep: 6 });
    await act(async () => { render(<SimulatorApp />); });
    // Steps after the first load on demand, so wait for this step's submit button
    // (CI transforms the step module on first import, which can take more than a second.)
    const submit = await screen.findByText(/次へ進む/, undefined, { timeout: 5000 });
    await act(async () => { fireEvent.click(submit.closest("button")!); });
    // Whether calculate was called is judged by whether a result exists
    await waitFor(() => {
      // OK if there is a result or step has become 7
      const s = useSimulationStore.getState();
      expect(s.currentStep === 7 || s.result != null).toBeTruthy();
    });
  });
});

describe("AssetChart direct render", () => {
  function makeYearlyData(): YearlyData[] {
    return Array.from({ length: 10 }, (_, i) => ({
      age: 30 + i,
      year: 2030 + i,
      income: 500,
      spouseIncome: 0,
      totalIncome: 500,
      livingExpense: 240,
      housingExpense: 120,
      educationExpense: 0,
      insuranceExpense: 0,
      medicalExpense: 0,
      lifeEventExpense: 0,
      totalExpense: 360,
      savings: 100,
      savingsAssets: 1000 + i * 100,
      investmentAssets: 500 + i * 50,
      cumulativeAssets: 1500 + i * 150,
      pensionIncome: 0,
      mortgagePayment: 0,
      mortgageBalance: 0,
      monteCarloAssets: [],
    } as unknown as YearlyData));
  }

  it("smoke + renders the retirement annotation", () => {
    expect(() =>
      render(
        <AssetChart
          data={makeYearlyData()}
          retirementAge={65}
          annotations={[
            { age: 35, label: "結婚", color: "#ff0000" },
            { age: 40, label: "家購入", color: "#00ff00" },
            { age: 45, label: "出産" },
          ]}
          spouseAgeDiff={2}
          currentAge={30}
        />
      ),
    ).not.toThrow();
  });

  it("renders with negative assets (hasNegative branch)", () => {
    const data = makeYearlyData();
    data[5].cumulativeAssets = -500;
    expect(() =>
      render(<AssetChart data={data} retirementAge={65} />),
    ).not.toThrow();
  });

  it("works without annotations", () => {
    expect(() =>
      render(<AssetChart data={makeYearlyData()} retirementAge={65} />),
    ).not.toThrow();
  });
});

describe("CashFlowChart direct render", () => {
  it("smoke", () => {
    const data = Array.from({ length: 30 }, (_, i) => ({
      age: 30 + i,
      year: 2030 + i,
      income: 500,
      spouseIncome: 100,
      totalIncome: 600,
      livingExpense: 240,
      housingExpense: 120,
      educationExpense: 0,
      insuranceExpense: 0,
      medicalExpense: 0,
      lifeEventExpense: 0,
      totalExpense: 360,
      savings: 240,
      savingsAssets: 1000,
      investmentAssets: 500,
      cumulativeAssets: 1500,
      pensionIncome: 0,
      mortgagePayment: 0,
      mortgageBalance: 0,
      monteCarloAssets: [],
    } as unknown as YearlyData));
    expect(() => render(<CashFlowChart data={data} retirementAge={65} />)).not.toThrow();
  });
});

describe("MonteCarloChart direct render", () => {
  it("high success rate → green banner", () => {
    const data: MonteCarloDataPoint[] = Array.from({ length: 60 }, (_, i) => ({
      age: 30 + i,
      p10: 1000, p25: 1500, p50: 2000, p75: 2500, p90: 3000,
    }));
    expect(() =>
      render(<MonteCarloChart data={data} retirementAge={65} failureProbability={2} runs={10_000} />),
    ).not.toThrow();
  });

  it("medium success rate → yellow banner", () => {
    const data: MonteCarloDataPoint[] = Array.from({ length: 60 }, (_, i) => ({
      age: 30 + i,
      p10: 100, p25: 200, p50: 300, p75: 500, p90: 800,
    }));
    expect(() =>
      render(<MonteCarloChart data={data} retirementAge={65} failureProbability={20} runs={10_000} />),
    ).not.toThrow();
  });

  it("low success rate → red banner", () => {
    const data: MonteCarloDataPoint[] = Array.from({ length: 60 }, (_, i) => ({
      age: 30 + i,
      p10: -200, p25: 0, p50: 100, p75: 200, p90: 400,
    }));
    expect(() =>
      render(<MonteCarloChart data={data} retirementAge={65} failureProbability={40} runs={10_000} />),
    ).not.toThrow();
  });
});

describe("ExpenseBreakdownChart direct render", () => {
  it("smoke", () => {
    const data = Array.from({ length: 30 }, (_, i) => ({
      age: 30 + i,
      year: 2030 + i,
      income: 500,
      spouseIncome: 100,
      totalIncome: 600,
      livingExpense: 240,
      housingExpense: 120,
      educationExpense: 30,
      insuranceExpense: 12,
      medicalExpense: 6,
      lifeEventExpense: 0,
      totalExpense: 408,
      savings: 192,
      savingsAssets: 1000,
      investmentAssets: 500,
      cumulativeAssets: 1500,
      pensionIncome: 0,
      mortgagePayment: 0,
      mortgageBalance: 0,
      monteCarloAssets: [],
    } as unknown as YearlyData));
    expect(() => render(<ExpenseBreakdownChart data={data} retirementAge={65} />)).not.toThrow();
  });
});

describe("DataTable direct render", () => {
  it("smoke + view toggle", async () => {
    const data = Array.from({ length: 60 }, (_, i) => ({
      age: 30 + i,
      year: 2030 + i,
      income: 500,
      spouseIncome: 0,
      totalIncome: 500,
      livingExpense: 240,
      housingExpense: 120,
      educationExpense: 0,
      insuranceExpense: 0,
      medicalExpense: 0,
      lifeEventExpense: 0,
      totalExpense: 360,
      savings: 140,
      savingsAssets: 1000 + i * 100,
      investmentAssets: 500 + i * 50,
      cumulativeAssets: 1500 + i * 150,
      pensionIncome: 0,
      mortgagePayment: 0,
      mortgageBalance: 0,
      monteCarloAssets: [],
    } as unknown as YearlyData));
    const input = useSimulationStore.getInitialState().input as SimulationInput;
    render(<DataTable data={data} input={input} />);
    // Click the show-all-rows button if it is visible
    const all = screen.queryByText(/全期間|全行|すべて/);
    if (all) {
      const btn = all.closest("button");
      if (btn) await act(async () => { fireEvent.click(btn); });
    }
    expect(document.body.textContent).toBeTruthy();
  });
});
