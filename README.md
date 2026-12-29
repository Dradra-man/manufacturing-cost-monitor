# Manufacturing Cost Intelligence

製造コストに関わる公開データ（材料費、人件費、エネルギー費、為替、物流費）を毎日自動で集め、一覧・比較できるダッシュボード。

- 画面: https://dradra-man.github.io/manufacturing-cost-intelligence/
- データ更新: [Actions「データ更新」](https://github.com/Dradra-man/manufacturing-cost-intelligence/actions/workflows/update.yml)（毎日1回）

## 使い方（手元のPC）

```
npm install
npm run collect     更新時期の情報源からデータを取得（全件は -- --force）
npm run export      画面用のデータを出力
npm run dev         画面を表示
npm test            自動テスト
```

## 資料

- [Phase 1 公開データソース調査](docs/phase1_data_sources.md)
- [Phase 2 設計](docs/phase2_design.md)
- [Phase 3 データ取得・蓄積](docs/phase3_result.md)
- [Phase 4 ダッシュボード](docs/phase4_result.md) / [ホーム画面](docs/phase4_home.md)
- [Phase 5 自動更新・運用](docs/phase5_operation.md)
- [Phase 6 動作確認・テスト結果](docs/phase6_test.md)

各データの出典と利用条件は、画面の「指標一覧」下部と各指標の詳細画面に表示している。
