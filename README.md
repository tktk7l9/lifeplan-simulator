# 🏔️ ライフプランシミュレーター

[![Keyway Secrets](https://www.keyway.sh/badge.svg?repo=tktk7l9/lifeplan-simulator)](https://www.keyway.sh/vaults/tktk7l9/lifeplan-simulator)

収入・支出・住宅・ライフイベント・投資を入力するだけで、老後（100歳まで）の資産推移をシミュレーションできる日本向けWebアプリです。完全無料・登録不要。

## 主な機能

- **7ステップ入力**（登山テーマ）: 基本情報・収入・支出・住宅・ライフイベント・投資・保険を順番に入力
- **詳細な税計算**: 所得税・住民税・社会保険料・住宅ローン控除・配偶者控除・扶養控除・青色申告控除を反映した手取り計算
- **投資シミュレーション**: NISA（生涯枠1,800万管理）・iDeCo・企業型DC・課税口座を月次複利で計算
- **年金概算**: 20〜59歳の国民年金と、22歳から退職までの厚生年金を試算し、65歳から受給（年金額は今の水準のまま物価スライドなし）。ねんきんネットの加入記録CSVを読み込むと、過去の分は記録で計算
- **モンテカルロシミュレーション**: 10,000回の確率的シミュレーション（乱数のシードは固定）で、90歳までに資産が尽きる確率を算出
- **感度分析（トルネードチャート）**: 各パラメータが資産に与える影響をランキング表示
- **シナリオ比較**: 保守・標準・楽観の3ケース比較
- **データインポート**: ねんきんネットCSV・MoneyForward CSVに対応
- **PDF出力**: 印刷用レポート生成
- **シミュレーション保存**: 複数プランをローカルに保存・比較

## 技術スタック

| 項目 | 内容 |
|------|------|
| フレームワーク | Next.js 16 (App Router) |
| UI | React 19 + Tailwind CSS v4 + Radix UI |
| 3D演出 | Three.js |
| グラフ | Recharts |
| フォーム | React Hook Form + Zod |
| 状態管理 | Zustand（localStorage永続化） |
| ホスティング | Cloudflare Workers（OpenNext）。CSP はリクエストごとの nonce を Worker が付与（`script-src` に `'unsafe-inline'` なし） |

## セットアップ

```bash
npm install
```

開発サーバーを起動（環境変数は不要）:

```bash
npm run dev
```

[http://localhost:3000](http://localhost:3000) をブラウザで開く。

## ライセンス

MIT
