import type { Metadata } from "next";
import { SimulatorApp } from "@/components/simulator/SimulatorApp";

export const metadata: Metadata = {
  title: "シミュレーター",
  description:
    "収入・支出・住宅・ライフイベント・投資の条件を入力して、100歳までの資産の推移と資金が持つ確率を試算する画面。登録不要・無料。",
  alternates: { canonical: "/simulator" },
};

export default function SimulatorPage() {
  return <SimulatorApp />;
}
