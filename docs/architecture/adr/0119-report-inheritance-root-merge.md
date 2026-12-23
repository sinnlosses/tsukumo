# `report` の差し戻しのあとの継承は根の props の併合に一本化し、最上位の欄は引き継いだ欄の分だけ土台から写す（2026-12-07）

ステータス: 一部置き換え（→ 0168）

覆された決定:

- 0168: `REPORT_ARGUMENT_FIELDS` は19欄に固定し、版は上げない（論点 3。一覧を固定で持つ方針は残る）

**根の props から `ReportCalledEvent` の最上位の欄への取り出しは、呼び出しごとに `reportEvents` の1回だけにする。差し戻しのあとの継承（`report-inheritance.ts` の `inherited`）は取り出しをやり直さず、根は全26鍵を `ROOT_INHERITANCE` の表で併合し、最上位の欄は「引き継いだ欄」と同じ判定で、表 `INHERITED_EVENT_KEYS`（引数の欄 → 最上位の鍵）の分だけ土台のイベントから写す。handler（`sdk-report-tool.ts`）が構造の検査の前に取り出しと継承をやり直して根を補う経路は外し、継承で併合した根を届いた一覧の根に当てて検査する。最上位の欄は読み手が多いので残す。`REPORT_ARGUMENT_FIELDS` は今の19欄に固定し、`REPORT_USAGE_FORMAT_VERSION` は上げない。`a2uiReportFields` が根を旧い引数の形へ組み直す往復は、この ADR では外さず、後段の2つの案に回す。**

ADR 0043（`report` の内部の表現を `components` に一本化する）の決定は変えない。この ADR はその上で、差し戻しのあとの継承の経路を1本にする判断の記録。計測の基準は作業ツリーの HEAD 57156005d（2026-12-07）。

## 課題

- `inherited` は、最上位の11欄を `from("x").x` の形で1行ずつ土台か出し直しから写し、根は `ROOT_INHERITANCE` の `copy` の鍵だけを併合していた。同じ欄の値が、最上位は手書きの行、根は表、の2か所で決まる
- handler の `withInheritedRootProps` が、構造の検査の前に `reportEvents` と継承をもう一度走らせ、根に `keyFigures`・`favor` を補い直していた。handler は1回の呼び出しで `reportEvents` を2回走らせ、流れの側（`sdk-message.ts`）の1回と合わせて3回になる
- 根の欄を1つ足した 85c5ac6f2（計測条件の欄。24ファイル）は、欄の配線だけで9か所（schema・`field-card-note.ts`・`part-card.ts`・`report-argument-size.ts`・`report-inheritance.ts`・`sdk-report-tool.ts`・`a2ui-report-view.ts`・`main-view-surface-shape.ts`・`report-usage-record.ts`）を変えた

## 計数

| 数えたもの                                                             | コマンド                                                                                                   | 結果                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `report` のイベントを扱う `src/` のファイル                            | `rg -l 'ReportCalledEvent\|kind === "report"\|case "report"' src`                                          | 37                                                                                                                                                                                                                                          |
| そのうち最上位の欄を `.欄名` で読むファイル                            | 上の37ファイルへ `rg -l "\.欄名\b"`                                                                        | task 11・conclusion 10・checks 8・favor 7・workPlanClosing 6・sessionRemaining 6・keyFigures 5・closing 5・waitingLine 4・sessionSummary 3・conclusionFirstSentence 3・title 2・conclusionSentenceChars 2（概数。別の型の同名の欄も当たる） |
| 根の schema の欄（`id`・`component`・`children` を除く）               | `REPORT_COMPONENT_SCHEMAS.Report.shape` の鍵                                                               | 23                                                                                                                                                                                                                                          |
| `REPORT_ARGUMENT_FIELDS`                                               | 同ファイルの配列                                                                                           | 19。根の欄のうち6つ（`notDone`・`figureNone`・`favorOptions`・`sources`・`terms`・`defs`）を持たず、根に無い旧名2つ（`sections`・`body`）を持つ                                                                                             |
| 根を持たない入力で継承を確かめる `report-inheritance.test.ts` のテスト | `rg -n '^\s*it(\.each)?\(' test/server/report/core/review/report-inheritance.test.ts` の21件を読んで仕分け | 9（最上位の欄を確かめる4件と、本文の欄を確かめる5件。根を持たない入力で土台なし・境目を確かめる2件は数えない）                                                                                                                              |
| `reportEvents` を呼ぶ `src/` の箇所                                    | `rg -n 'reportEvents\(' src`                                                                               | 4（流れの側・疑似の駆動・handler の2か所）                                                                                                                                                                                                  |

## 決めたこと

### 論点 1: 取り出しと継承の形

**採る: 根は全鍵で併合し、最上位の欄は取り出し済みの値を表で写す（形 1）。**

- `ROOT_INHERITANCE` の種類は `copy`・`figure-frame`・`retrospective`・`resent-only` の4つにする。最上位の欄として引き継いでいた `event-field` は `copy` に統合し、根の全26鍵を併合する。「渡したか」は今と同じく出し直しの根の鍵で判定する
- 最上位の欄は、表 `INHERITED_EVENT_KEYS`（`satisfies Record<ReportArgumentField, readonly (keyof ReportCalledEvent)[]>`）が引数の欄ごとに写す鍵を持つ。`conclusion` は `conclusion`・`conclusionSentenceChars`・`conclusionFirstSentence` の3つ、根だけに在る欄（`workDone`・`figure` など）と本文の欄は空
- 写すかの判定は `inheritedFields` と同じ集合（`argumentChars.fields` から決める）。記録に「引き継いだ」と書く欄と、値を写す欄が1つの判定で決まる
- 根を持たないイベント（旧い transcript の本文を省いた出し直し、根を持たない手書きの入力）も同じ式で通る
- handler は `reportEvents` を1回だけ走らせ、継承で埋めた値の根（併合した根）を、届いた一覧の根に当てて構造の検査をする。取り出せなかったときは届いた一覧のまま検査する。辿れない部品を捨てるときは、埋めた値の一覧から除くだけで、取り出し直さない（最上位の欄は根から取り出すので、辿れない部品を除いても変わらない）
- 構造の検査を、埋めた値の一覧そのものに当てる形は採らない。根を書かない一覧を出し直すと、継承は本文を土台から引き継ぐので、埋めた値の一覧は土台の一覧になる。検査が書いた一覧でなく土台の一覧を見て、今は `missing-root` で差し戻す呼び出しが通ってしまう（試した形で、この経路を確かめるテストが落ちた）

### 論点 2: 最上位の欄を残すか

**採る: 残す。** 読み手が欄ごとに2〜11ファイルある（計数の表）。頭（結論・数・検証）の描画も最上位を読む。根だけを持ち主にして読み手を導出に替えると、37ファイルの読み方が変わる。

### 論点 3: `REPORT_ARGUMENT_FIELDS` と使われ方の記録

**採る: 今の19欄に固定し、`REPORT_USAGE_FORMAT_VERSION` は上げない。**

- 根の schema から導くと、根に欄を足すたびに使われ方の記録の語彙（`notDone`・`favorOptions` など）が黙って広がり、版を上げる手作業を型が強制しない
- 固定なら、新しい根の欄は全体の字数にだけ数え（`report-argument-size.ts` の頭の説明のとおり）、`report-argument-size.ts`・`report-usage-record.ts` の修正が要らない
- ADR 0043 論点 3（`argumentChars.fields` と `inheritedFields` は旧い欄名で書き続ける）と食い違わない

### 論点 4: 段取り

**採る: 根の併合と handler の補い直しの撤去までを1つの変更にし、`a2uiReportFields` の往復の撤去は後段の2つに分ける。** 往復を外すと `argumentChars.fields` の数え方（`sections` は旧い形の JSON の長さで数えている）が変わり、版と ADR 0043 論点 3 の判断が要る。

## 振る舞いの差

根を読む検査が、引き継いだ最上位の欄の値も見るようになる。これまで根へ戻していたのは handler の `keyFigures`・`favor` だけだった。

- 構造の検査の `checks[].supports`: 出し直しで節の ID を変えて `checks` を省くと、引き継いだ `supports` が辿れず `supports-undefined` で差し戻る。これまでは通って、辿れない `supports` のまま描かれていた
- 出典の印の数（`citation.ts` の印の総数）: 根の文字の欄のうち、検査用の欄を別に持つ4欄（`conclusion`・`favor`・`keyFigures`・`checks`）を除く欄（`title`・`closing`・`waitingLine`・`sessionSummary`・`sessionRemaining`・`continueRequest` など）を引き継いだとき、その印も数える
- どちらも、引き継いだ値を今回の本文に照らす向きの差で、描いた report に辿れない参照や置けない印が残る経路を塞ぐ
- 描いた report の根（`components`）に、引き継いだ最上位の欄も載る。根のこれらの鍵を描画に使う読み手は無い（頭は最上位を読む。草稿の面が根を読むのは書きかけの部品で、継承を通らない）

変えないこと: 継承の規則（省いた欄は土台の値、空の値は上書き、`figure` と `retrospective.blocks` は指す ID の部品が今回の一覧に在るときだけ）、本文を渡した出し直しの本文の欄の扱い、`sessionRemaining` を渡して `continueRequest` を省くと `request` が入らない今の振る舞い。

## 採らなかった案

| 案                                                                              | 採らない理由                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 形 2: 根だけを持ち主にし、併合した根から最上位の欄を取り出し直す                | 取り出しに要る表情の名前の一覧を継承へ通す配線が、`CallReview` を作る4か所（`sdk-driver.ts`・`fake-driver.ts`・`session-restore.ts`・`session-digest.ts`）に増える。根を持たないイベントでは導出元が無く、旧い経路の分岐が残る。`sessionRemaining` は `task`・`continueRequest` と組で取り出すので、取り出し直すと値が変わる組み合わせがある。取り出し直す値は、どれも書いた呼び出しの取り出しで検証済みで、同じ値になるだけ |
| `REPORT_ARGUMENT_FIELDS` を根の schema の鍵と旧名（`sections`・`body`）から導く | 論点 3。記録の語彙が黙って広がり、版を上げる判断を型が強制しない                                                                                                                                                                                                                                                                                                                                                             |
| 最上位の欄を外し、読み手を根からの導出に替える                                  | 論点 2。読み手が多く、変更が継承の経路の外へ広がる                                                                                                                                                                                                                                                                                                                                                                           |
| 今の形のまま                                                                    | 最上位の欄が手書きの11行と handler の補い直しの2か所で決まり、根の欄を足すたびに `report-inheritance.ts`・`sdk-report-tool.ts` の両方を直すことになる                                                                                                                                                                                                                                                                        |

## 試した結果

この ADR の変更を入れた作業ツリーで、根の schema に `copy` の欄（文字列1つ）を試しに足し、試したあと破棄した。

| 検査                                            | 結果                                                                          |
| ----------------------------------------------- | ----------------------------------------------------------------------------- |
| `pnpm exec tsc --noEmit -p .`（欄を足した直後） | エラー1件。`report-inheritance.ts` の `ROOT_INHERITANCE` に鍵が無い（TS2741） |
| 同じ（`ROOT_INHERITANCE` に1行足したあと）      | エラー0件                                                                     |
| `pnpm exec vitest run`（4つのプロジェクト）     | 1233 ファイル・11919 件すべて成功                                             |

85c5ac6f2 で変えた9か所との比べ:

- 配線（型か検査が要求する）: schema と `ROOT_INHERITANCE` の1行の2か所
- 要らなくなった: `sdk-report-tool.ts`（根を丸ごと当てるので、相方を見る検査のための補い直しが要らない）・`report-argument-size.ts` と `report-usage-record.ts`（`REPORT_ARGUMENT_FIELDS` を固定したので、記録の語彙と版が動かない）の3か所
- 欄の中身として残る: 案内の `field-card-note.ts`・`part-card.ts` と、描画の `a2ui-report-view.ts`・`main-view-surface-shape.ts` の4か所。欄を説明する・描くときだけ要り、型も検査も要求しない
- 根だけでなく最上位の欄にも取り出す欄（頭が読む欄）を足すときは、`reportEvents` の取り出し・`INHERITED_EVENT_KEYS` の1行・`REPORT_ARGUMENT_FIELDS` が加わる

## 後段の案

1. `reportEvents` の最上位の欄を、静的な一覧の根の props から直接取り出す。`a2uiReportFields` の出力は `argumentChars.fields` の数えにだけ使う。名指すファイル: `sdk-report-message.ts`・`a2ui-report-message.ts`。この ADR の変更に依存し、1コミット
2. `argumentChars.fields` を根の鍵と本文の有無から数え、`a2uiReportFields` と旧い形への組み直しを外す。`sections` の字数の数え方が変わるので `REPORT_USAGE_FORMAT_VERSION` を上げ、ADR 0043 論点 3 との関係を新しい ADR で決める。名指すファイル: `a2ui-report-input.ts`・`a2ui-report-message.ts`・`sdk-report-message.ts`・`report-usage-record.ts`。案 1 に依存する

## 既存の ADR との関係

- ADR 0043: 食い違いなし。旧い記録の復元（`legacyReportComponents` の経路）と、旧い欄名で書き続ける使われ方の記録（論点 3）を変えない。後段の案 2 は論点 3 との関係を決め直す

## 再検討の条件

- 最上位の欄の読み手が減り、根だけを持ち主にしても描画と検査の読み方が変わらなくなったら、論点 2 を決め直す
- 使われ方の記録で、根だけに在る欄（`notDone`・`favorOptions` など）の渡し方を集計したくなったら、論点 3 を決め直す（版を上げる）
