# アーキテクチャ詳細

ステータス: **正典**。

責務: 層と機能のエッジ・置き場所の基準・プロトコルの不変条件・動きの順序・安全の境界など、コードを
1ファイル読んでも分からない構造の規則だけを持つ、全体構造の入口。ブラウザ側・キャラクターパック・
テスト・ビルドの詳細は `docs/architecture/` へ、個々の設計判断の本文は `docs/architecture/adr/` へ分けている。
読む時: 新しい機能の置き場所に迷ったとき、層や機能どうしのエッジを確かめたいとき、「なぜ今の形なのか」を確かめたいとき。
直す時: 層・機能のエッジや置き場所の基準を変えたとき。設計判断の記録と ADR の一覧は `docs/architecture/adr.md` を直す。

ほかは持ち主へ返す:

| 種類                                 | 返す先                                                    |
| ------------------------------------ | --------------------------------------------------------- |
| コードの写し                         | **削除**（`docs/history/` へ移さない）                    |
| 機能の仕様                           | `docs/architecture/chat-mode.md` / `docs/requirements.md` |
| 経緯と実測                           | `docs/history/`                                           |
| 「なぜこの形か」で残す価値があるもの | `docs/architecture/adr.md`                                |

## このドキュメントの読み方

| 知りたいこと                                     | 見る場所                                           |
| ------------------------------------------------ | -------------------------------------------------- |
| 各関数の引数・戻り値・分岐条件                   | **コード側のドキュメンテーションコメントが正典**   |
| 何をどこに置くか                                 | 「新しいコードを置く場所」（原則1〜5の本文もここ） |
| なぜ今の形なのか（別の形に直そうとする前に読む） | `docs/architecture/adr.md`                         |
| 描画結果をどう検証するか                         | `docs/architecture/testing.md`「手で確かめること」 |
| 要件そのもの（やること・やらないこと）           | `docs/requirements.md` が正典                      |

**各関数の詳しい振る舞いはコード側のコメントが正典。** ここには1〜2行の責務の要約と、
コードを読んでも分からないこと（なぜその置き場所なのか、なぜその案を採らなかったのか）だけを書く。

### このファイルは目次

このファイルは子のファイルの目次を持つ入口で、本文は子のファイル（`docs/architecture/`）に、
設計判断の ADR の表は `docs/architecture/adr.md` にある。下の目次で子を1つ特定し、その子のファイルを丸ごと読む。

**このファイルには「いまどうなっているか」だけを書く。** 却下した案の理由・値の根拠の実測・
覆した決定の記録は `docs/history/` に置き、ここからは1行で参照する（日付は書かない。検査は `test/scripts/document/date-mention.test.ts`）。何を残して何を移すかの表は
`docs/requirements.md`「正典に残すもの・`docs/history/` へ移すもの」。

## 目次

この表は `pnpm run format` が子のファイルの責務の行から書き直すので、手で直さない。

| ファイル                                        | 説明                                                                                                                                                                                                                                                |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/architecture/adr.md`                      | 設計判断の ADR の一覧と、ADR のステータスの規則を持つ。                                                                                                                                                                                             |
| `docs/architecture/architecture-map-measure.md` | 地図のファイル（`.architecture-map.json`）の任意の欄 `measures` — 集計期間・集計した物差しの種類・兆候の欄・種類ごとの根拠の欄・対処の類型・並び順・承知した兆候と地図の定義の承知の書式・傾向・成果の入力 — を持つ。                               |
| `docs/architecture/architecture-map.md`         | tsukumo が地図のファイル（`.architecture-map.json`）に対して定める契約 — 置き場・欄と必須か・モジュールの ID とパス・版・作り手の義務・読まないものと読めないとき・モジュールを指す語 — を1か所に持つ。                                             |
| `docs/architecture/browser-box.md`              | `src/browser/` の箱ごとに置くものと import してよい先、上げる・下ろす引き金、領域の機能（枠・画面）と置かれる機能のエッジを持つ（ディレクトリの節の後半と、領域の機能の節）。                                                                       |
| `docs/architecture/browser.md`                  | ブラウザ側（`src/browser/`）の中の規則。                                                                                                                                                                                                            |
| `docs/architecture/build.md`                    | 事前の組み立て、作り直しを押す仕組み（HMR）、足す依存の一覧、リポジトリの外に置いたものを持つ。                                                                                                                                                     |
| `docs/architecture/character-pack.md`           | キャラクターパックの形・探索順・`systemPrompt` の append の並び、画面から書くときの                                                                                                                                                                 |
| `docs/architecture/chat-mode.md`                | レポートを出さない場としての雑談モードの仕様（遡れる幅、記憶の層と忘却、定着、                                                                                                                                                                      |
| `docs/architecture/code-placement.md`           | 新しいコードを置くディレクトリの割り当てと、置き場所を決める原則1〜5の判断材料を持つ。                                                                                                                                                              |
| `docs/architecture/command-procedure.md`        | 画面からのコマンドと読み取りの手続き（oRPC）を、どの機能が受け、どの条件で断るかの置き方と、許す依存のエッジを持つ。                                                                                                                                |
| `docs/architecture/container-presenter.md`      | ブラウザ側の機能（枠・画面・置かれる機能）の中を、振る舞いの種類の数で container / presenter と `hooks/`・`domain/` に割る基準を持つ。                                                                                                              |
| `docs/architecture/conversation-safety.md`      | 会話内容と安全の表（バインド先・Origin・起動トークン・ディスク・ブラウザ側のメモリ・CSP・ログ、雑談の記憶、計測・診断の記録、手元の記録）と、テストのフィクスチャ、表のあとの前提（生の会話・127.0.0.1 の割り切り・`~/.tsukumo/` の再利用）を持つ。 |
| `docs/architecture/core-and-adapter.md`         | 判断（core）と境界（adapter）の境目、SDK に触るファイルの分け方、代の持ち物、ツールで受け取るものと使い捨ての `query()` の形など、1ファイルを読んでも分からない横断の規則を持つ。                                                                   |
| `docs/architecture/directory.md`                | リポジトリのディレクトリの木と、設定・タスク一覧の読み元の置き場、ファイル名の付け方、ページの形を持つ（ディレクトリの節の前半）。                                                                                                                  |
| `docs/architecture/display.md`                  | セリフとレポートの出力分離、レポートの記法の規約、立ち絵・吹き出し・メインビュー・                                                                                                                                                                  |
| `docs/architecture/lib-and-utils-criterion.md`  | どの層の中にも作れる `lib/` と `utils/` に、tsukumo の語彙を名乗らない道具を振り分ける基準と、`utils/` の歯止めを持つ。                                                                                                                             |
| `docs/architecture/overview-and-layer.md`       | 全体構成の前置き（1つのプロセス・データの流れ3本・外へ出る経路を作らないこと・層の図）と、層と依存の向きを持つ。                                                                                                                                    |
| `docs/architecture/runtime-flow.md`             | 起動・接続・依頼・答え待ち・再接続の順序を持つ。                                                                                                                                                                                                    |
| `docs/architecture/screen-design.md`            | 見た目（色・書体・レイアウトの計画とトークン、誰が差せるか、雑談モードの画面、背景、                                                                                                                                                                |
| `docs/architecture/server-feature.md`           | `src/server/` を割る機能の一覧と、どの機能にも属さない共有モジュール、機能どうしの import の規則とエッジの表を持つ。                                                                                                                                |
| `docs/architecture/session-restore.md`          | 復元を新しい形に載せる仕組みと、複数化をやらないこと、ビューの本文の持ち方と再接続を持つ。                                                                                                                                                          |
| `docs/architecture/shared-contract.md`          | サーバとブラウザが共有する契約（イベント・状態・コマンド・フレーム・版）について、コードから読み取れない決定を持つ。                                                                                                                                |
| `docs/architecture/shared-feature.md`           | `src/shared/` を割る機能の置き場と、機能の決め方・エッジの規則を持つ。                                                                                                                                                                              |
| `docs/architecture/stage-item.md`               | キャラビューの席に置くアイテムの一覧と席の選択の置き場と形、画面から足すときの受け取り方と                                                                                                                                                          |
| `docs/architecture/testing.md`                  | 対象ごとのテストの方法、E2E（走らせ方・成果物・シナリオ）、手で確かめる手順を持つ。                                                                                                                                                                 |
| `docs/architecture/workflow-contract.md`        | tsukumo がワークフロー（タスクをフェーズに分けて送り出す手順）に対して定める契約 — 受けるツールの名前と引数の意味、                                                                                                                                 |

## 設計判断（なぜ今の形なのか）

ADR の一覧と、ADR のステータスの規則は `docs/architecture/adr.md`。
