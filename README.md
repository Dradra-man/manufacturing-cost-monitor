# Manufacturing Cost Monitor

製造コストに関わる公開データ（材料費、人件費、エネルギー費、為替、物流費）を毎日自動で集め、一覧・比較できるダッシュボード。

- 画面: https://dradra-man.github.io/manufacturing-cost-monitor/
- データ更新: [Actions「データ更新」](https://github.com/Dradra-man/manufacturing-cost-monitor/actions/workflows/update.yml)（毎日1回）

## 使い方（手元のPC）

```
npm install
npm run collect     更新時期の情報源からデータを取得（全件は -- --force）
npm run export      画面用のデータを出力
npm run dev         画面を表示
npm test            自動テスト
```

## 資料

- [仕様書](docs/spec.md)
- [Phase 1 公開データソース調査](docs/phase1_data_sources.md)
- [Phase 2 設計](docs/phase2_design.md)
- [Phase 3 データ取得・蓄積](docs/phase3_result.md)
- [Phase 4 ダッシュボード](docs/phase4_result.md) / [ホーム画面](docs/phase4_home.md)
- [Phase 5 自動更新・運用](docs/phase5_operation.md)
- [Phase 6 動作確認・テスト結果](docs/phase6_test.md)
- [OECDデータの利用規約への対応](docs/oecd_compliance.md)

## データの情報源と利用規約

| 情報源 | 主なデータ | 利用規約 |
|---|---|---|
| [世界銀行](https://www.worldbank.org/en/research/commodity-markets) | 一次産品の国際価格 | [Terms of Use for Datasets](https://www.worldbank.org/en/about/legal/terms-of-use-for-datasets)（CC BY 4.0） |
| [財務省貿易統計（e-Stat）](https://www.customs.go.jp/toukei/info/) | 日本の輸入単価（加工して作成） | [e-Stat 利用規約](https://www.e-stat.go.jp/terms-of-use) |
| [中国国家統計局](https://www.stats.gov.cn/english/) | 中国の流通価格 | [Terms of Service](https://www.stats.gov.cn/english/nbs/200701/t20070104_59236.html) |
| [Eurostat](https://ec.europa.eu/eurostat) | 欧州の電力、ガス、労働コスト、物価指数 | [Copyright notice](https://ec.europa.eu/eurostat/help/copyright-notice) |
| [米国労働統計局（BLS）](https://www.bls.gov/) | 米国の物価指数、時給 | [API Terms of Service](https://www.bls.gov/developers/termsOfService.htm) |
| [ILOSTAT](https://ilostat.ilo.org/) | 国別の賃金、最低賃金 | [Rights and permissions](https://www.ilo.org/rights-and-permissions) |
| [OECD](https://www.oecd.org/en/data.html) | 製造業の賃金指数 | [Terms and Conditions](https://www.oecd.org/en/about/terms-conditions.html)「3. Data」 |
| [厚生労働省](https://www.mhlw.go.jp/) | 日本の最低賃金（加工して作成） | [利用規約](https://www.mhlw.go.jp/chosakuken/index.html)（PDL1.0） |
| [日本卸電力取引所（JEPX）](https://www.jepx.jp/) | 日本の卸電力価格（日平均は本サイトで算出） | [免責事項・著作権](https://www.jepx.jp/disclaimer/) |
| [Frankfurter](https://frankfurter.dev/) | 為替の参考レート | [公式サイトのFAQ](https://frankfurter.dev/) |

変動率、指数への換算、単価は本サイトで計算したもので、各提供元の公式見解ではない。本サイトは、どの提供元からも承認や推奨を受けていない。

各指標の出典と利用条件は、詳細画面とCSVにも表示している。再利用するときは、各提供元の規約を確認すること。
