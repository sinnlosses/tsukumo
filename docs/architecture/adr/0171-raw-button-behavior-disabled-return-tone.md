# 素の `<button>` の押せないを `aria-disabled` に、板の口を `dialog` に、択一を `SegmentedControl` の `tone` に寄せる（2026-12-24）

ステータス: 採用

**`ui/` へ寄せると挙動が変わる素の `<button>` 7 箇所（3型）を、利用者が選んだ方針で寄せる。押せないとき Tab から外れる4箇所は、押せないを `aria-disabled` の1通りにそろえ、Tab で止めて理由を `title` で読ませる。答え待ちのカードの板を開く2箇所は `Button` の `ghost` と `disclosure: { kind: "dialog" }` に寄せ、閉じたら押した口へフォーカスを戻す。ドラフトの仕分けの択一は、`SegmentItem` に意味の色の `tone?: "ok" | "ng"` を足して `SegmentedControl` に寄せる。`Button` の押せないの約束と、板の正典（`docs/architecture/screen-design/narrow-screen.md`「板」）は変えない。**

この ADR は ADR 0052 論点 7（役・アクセシブルネーム・状態の aria を保つ）と ADR 0053 論点 3（意味で分けている区別は部品の側で足す）を、ADR 0170 で見た目の方針が決まったあとに残った挙動の3型へ当てはめる。0052・0053・0170 の決定は覆さない。ただし `tone` の色の規則を `ui/` の CSS Modules に置くのは、0053 論点 3「`ui/` の部品の CSS Modules に書いてよいのは配置だけ」の例外になる（論点 3）。

見本は `docs/history/mockup/raw-button-behavior-2026-12-24/compare.html`（型ごとに今・寄せた後・部品の約束を変えた後を並べ、押せないと戻り先は Chromium と WebKit で Tab・Enter・Esc を押した手順と画を、択一は 1400・720・390 の休止・hover・フォーカスの輪・選んだ形を撮った）。言葉と見本が食い違ったら見本が勝つ。ただし論点 3 の `SegmentItem` の欄の形は、見本を撮った仮の形（`className?: string`）でなくこの ADR が勝つ。分類の記録は `docs/research/raw-button-classification.md`。

## 何が困っていたか

素の `<button>` の分類で、属性（分類の観点 (2)）で落ちた型のうち次の3型は、寄せるには今の挙動か部品の約束のどちらかを変える必要があった。

| 型                   | 箇所 | 今の挙動                                                                          | `ui/` へ寄せると                                                                   |
| -------------------- | ---- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `C-native-disabled`  | 4    | 素の `disabled` で、押せないとき Tab から外れる                                   | `Button` は押せないを `aria-disabled` の1通りで表すので、押せないのに Tab で止まる |
| `C-dialog-no-return` | 2    | `aria-haspopup="dialog"` だが、押しても `focusPressedOpener` を呼ばない           | `Button` の `dialog` は呼ぶので、板を閉じたときのフォーカスの戻り先が変わる        |
| `C-radio-choice`     | 1    | `role="radio"` と `aria-checked` の択一で、選択肢ごとに色（`CHOICE_CLASS`）が違う | 役の合う `SegmentedControl` は選択肢ごとの色を出せず、Tab の止まり方も変わる       |

位置は 2026-12-24 の main（`9e56dae09`）で、`C-native-disabled` が `session-outline.tsx:222`（戻る口）・`:244`（ピン）、`usage-proposal-card.tsx:126`（提案の主ボタン）、`usage-review-card.tsx:274`（「もう一度見てもらう」）。`C-dialog-no-return` が `presentational-pending-ask-card.tsx:53`（「詳しく」）・`:83`（「ほか n」）。`C-radio-choice` が `draft-sort-panel.tsx:131`。

## 論点 1: 押せないとき

**採る（利用者の決定）: (b) 4箇所の押せないを `aria-disabled` の1通りにそろえる。押せないあいだも Tab で止まり、理由は `title` で読ませる。** `docs/architecture/browser/bundle-style-component.md` の `Button` の項はすでに1通りなので変えない。

| 箇所                             | 寄せ方                                                                                                                                    | 理由の受け渡し                                                                                                                               |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `session-outline.tsx:244` ピン   | `Button` の `outline`                                                                                                                     | 今のまま（`availability` から `title` を引く）                                                                                               |
| `usage-review-card.tsx:274`      | `Button` の `outline`                                                                                                                     | `review.retry.reason` を `title` に渡す（今は `title` を持たず、横の段落だけが理由を言う）                                                   |
| `usage-proposal-card.tsx:126`    | `Button` の `outline`                                                                                                                     | `UsageProposalCard` の `disabled: boolean` を `blockedReason?: string`（無いときは押せる）に替え、`disabled` と `title` の両方をそこから出す |
| `session-outline.tsx:222` 戻る口 | 見た目は素の `<button>` のまま。`disabled` を `aria-disabled={blockedTitle !== undefined}` に替え、押せないあいだは `onReturn` を呼ばない | 今のまま（`blockedTitle` を `title` に渡す）                                                                                                 |

- 提案の主ボタンの `blockedReason?: string` は、押せないことと理由を1つの値で持つ。理由の無い押せないを型で作れない。同じ画面群の `ReturnButton` の `blockedTitle?: string` と同じ形で、呼ぶ側の `ResultReviewCard` が今持つ `blockedReason` をそのまま渡す
- 戻る口は accent の線と `--surface-accent` の地で、どの variant にも当たらない（ADR 0170 論点 3 と同じ扱い）。押せないの扱いだけ `Button` とそろえ、同じファイルの `SessionRow` の本体のボタン（`aria-disabled={blocked}` と `if (!blocked)`）と同じ書き方にする。呼び手が1つなので共通の関数は作らない

理由:

- 押せないを `aria-disabled` の1通りにするのは、ADR 0052 論点 7 と `bundle-style-component.md` の `Button` の項がすでに決めている。同じ画面の `Button`（`session-detail-panel.tsx` の `SessionPinToggle`・`usage-review-card.tsx` の「減らし方を見てもらう」）は押せないときも Tab で止まっており、4箇所だけが違っていた
- 見本で、素の `disabled` は Chromium・WebKit とも Tab で飛ばされ、`aria-disabled` は止まると確かめた。ピンの器（`.outline-session-pin-slot`）は hover と `:focus-within` のあいだだけ見えるので、Tab で止まると押せない口が現れ、理由の `title`「ピンは5件まで。どれかを外すと挿せる」が読める。利用者はこの見え方を見て選んだ

採らなかった案:

- (a) `Button` に Tab から外れる押せないを足す: 押せないの出し方が2通りになり、凍結した 0052 論点 7 と `bundle-style-component.md` の「1通り」を改めることになる。どちらを使うかの判断が呼ぶ側ごとに要る
- (c) 素のまま残す: 4箇所の押せないがキーボードで見えず、理由も読めないまま、同じ画面の `Button` と止まり方が食い違い続ける

## 論点 2: 答え待ちのカードの板の口の戻り先

**採る（利用者の決定）: 2箇所を `Button` の `ghost` と `disclosure: { kind: "dialog" }` に寄せる。板を閉じたら押した口へフォーカスが戻る。** `narrow-screen.md`「板」の「閉じたら押した口へフォーカスを戻す」は変えない。

理由:

- 板の正典が戻り先を「押した口」と決めており、今の2箇所は WebKit で押して開くとそれを満たさない。見本で、WebKit で「詳しく」を押して開き Esc で閉じると、今は `body` に落ちて次の Tab が入力欄へ飛び、寄せると「詳しく」へ戻って次の Tab が「ほか 2」に止まった。Chromium と、Tab で当てて Enter で開く道は、今も寄せた後も「詳しく」へ戻る
- `Button` の `dialog` は押したとき `onClick` の前に `focusPressedOpener` を呼ぶので、新しい形は要らない。見た目は静かな字の口で、ADR 0170 論点 1 の `C-quiet-text` と同じく `ghost` に寄せる

採らなかった案:

- 素のまま残す: WebKit で板の正典を満たさないまま残る
- `Button` に戻り先を預けない `dialog` を足す: 板の正典と食い違う形を部品の語彙に入れることになる

## 論点 3: 択一の色

**採る（利用者の決定）: `SegmentItem<T>` に `readonly tone?: "ok" | "ng"` を足し、ドラフトの仕分けを `SegmentedControl` に寄せる。選んだ札の地・字・印の色は部品が `tone` から決め、呼ぶ側は色を書かない。省略は Astryx の選んだ札の顔。**

| `tone` | 選んだ札の地                                           | 字           | チェックの印 |
| ------ | ------------------------------------------------------ | ------------ | ------------ |
| `ok`   | `color-mix(in srgb, var(--state-ok) 18%, transparent)` | `--state-ok` | 字と同じ     |
| `ng`   | `color-mix(in srgb, var(--state-ng) 10%, transparent)` | `--ink`      | `--state-ng` |
| 省略   | Astryx の選んだ札の顔                                  | Astryx       | Astryx       |

- 値は今の `draft-sort-sheet.module.css` の `draft-sort-plan`・`draft-sort-drop` の値で、`ng` の地を薄く留めるのは字の対比を下限より上に保つため
- 仕分けは `CHOICE_CLASS` を `DraftSortChoice` → `tone` の表（`plan: "ok"`・`drop: "ng"`・`later` は無し。`satisfies Record<DraftSortChoice, …>`）に替え、`SegmentedControl` に `label`「<ID> の仕分け」・`size="sm"`・`fit="content"` で渡す。`later` の今の地 `--surface-raised` は意味の区別でないので落とし、Astryx の顔にする
- チェックの印は今ある `icon` の口で、呼ぶ側が選んだ札にだけ渡す。`later` も選ぶと印が出るので、印は `tone` と別の軸にする
- `tone` の値は使う2つだけにする（`bundle-style-component.md`「値を足すのは使う箇所が出たときだけ」）。省略可にするのは `SegmentItem` のほかの欄（`icon`・`count`）と同じで、必須にすると `SegmentedControl` を使う今の呼び出し側を全部書き換えることになる。`"neutral"` を値に入れると「無い」が2通りになる
- キーボードは、今の3つとも Tab で止まり矢印が効かない形から、Astryx の選んだ札だけが Tab で止まり、矢印で選び直す形に変わる。利用者は見本でこの変化を受け入れた。役 `radiogroup` の名前「<ID> の仕分け」と札の名前（「計画」など）は変えない

色の規則の置き場:

- 規則は `src/browser/components/ui/segmented-control/segmented-control.module.css` の1か所に置く。テーマの `components`（`tsukumo-*-override.ts`）の鍵は部品の要素への `[data-prop="value"]` と擬似クラスまでで（`defineTheme.ts` の `StyleOverrides`）、Astryx が包むチェックの印の span に届かない。地と字だけテーマ、印だけ CSS Modules と分けると、1つの意味に持ち主が2つになる
- これは ADR 0053 論点 3「`ui/` の部品の CSS Modules に書いてよいのは、置き場所・寸法のように Astryx の props に口が無い配置だけ」の例外になる。同じファイルの `counted`（件数を名前の span の `::after` に描き、色を当てる）が同じ理由の前例

理由:

- 選択肢ごとの色は `--state-ok`・`--state-ng` の意味の色で、ADR 0053 論点 3 の物差しでは意味の区別に当たる。落とすと「計画」と「却下」の選んだ形が同じ顔になる
- 意味を渡して見た目を部品が持つと、意味の色の持ち主が `ui/segmented-control` の1つになり、呼ぶ側が知ることが意味の語だけになる

採らなかった案:

| 案                                                                                                                              | 採らなかった理由                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SegmentItem` に `className?: string` を足し、機能の CSS が `[aria-checked="true"]` と `svg` で色を当てる（見本を撮った仮の形） | 呼ぶ側が Astryx の DOM（`aria-checked`・印の span）を知る。項目の配列の中の `className:` は `test/architecture/style.test.ts`「components/ui/ の部品の className」の `className={` の走査に掛からず、色を書いても通る。`segmented-control.tsx` は `count` のある項目に `className: styles["counted"]` を後から広げるので、件数と色を両方渡すと色の class が消える |
| 色をやめて寄せる                                                                                                                | 意味の区別を落とす（上の理由）                                                                                                                                                                                                                                                                                                                                    |
| 素のまま残す                                                                                                                    | 群の `overflow: hidden` がフォーカスの輪を切り、縦線だけが見える今の形が残る。択一の札が `ui/` の外に見た目と役を持ち続ける                                                                                                                                                                                                                                       |
| 地と字をテーマの `components`、印を CSS Modules に分ける                                                                        | 1つの意味に持ち主が2つになる                                                                                                                                                                                                                                                                                                                                      |

## 論点 4: 実装の切り方

| 中身                                                                              | 箇所                                                                                          | 先に済ませる課題                                                                           |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 押せない4箇所を `aria-disabled` にそろえ、3箇所を `outline` に寄せる              | `session-outline.tsx:222`・`:244`、`usage-proposal-card.tsx:126`、`usage-review-card.tsx:274` | `outline` を足す課題（ADR 0170 論点 4 の順 3）。同じ使用量のファイルを順 1・3 の課題も書く |
| 答え待ちのカードの「詳しく」「ほか n」を `Button` の `ghost` と `dialog` に寄せる | `presentational-pending-ask-card.tsx:53`・`:83`                                               | 答え待ちのカードの5箇所を寄せる課題（ADR 0170 論点 4 の順 4。同じファイル）                |
| `SegmentedControl` に `tone` を足し、ドラフトの仕分けを寄せる                     | `draft-sort-panel.tsx:131`                                                                    | なし                                                                                       |

- 3件に分ける。先に済ませる課題とファイルが重ならない。押せないの4箇所は決定が1つで、`session-outline.tsx` の2箇所が同じファイルなので1件にまとめる
- 択一の件（`ui/segmented-control`・`features/task-board/`）は `Button` の直列（ADR 0170 論点 4）とファイルが重ならないので、待たずに並べる
- 件数の台帳 `raw-button`（`test/architecture/count-ledger/raw-button.json`）は全件が下げるが、生成物（`scripts/document/generated-document.ts`）なので、載せ直して `pnpm run format` を打てば解ける。直列にする理由にしない

## 7 箇所に当てる見た目

| 箇所                                     | 型                   | 当てるもの                    | 理由                                                                                                                                       |
| ---------------------------------------- | -------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `session-outline.tsx:244` ピン           | `C-native-disabled`  | `Button` の `outline`         | 1px `--rule` の枠と `--surface-raised` の地の枠つきの口                                                                                    |
| `usage-proposal-card.tsx:126`            | `C-native-disabled`  | `Button` の `outline`         | accent 寄りの 1px の線と字の枠つきの口                                                                                                     |
| `usage-review-card.tsx:274`              | `C-native-disabled`  | `Button` の `outline`         | 1px `--usage-rule` の枠つきの口。画面固有の `--usage-*` の線と字は、ADR 0170 論点 2 の同じ画面の3箇所と同じく `outline` のトークンへ丸める |
| `session-outline.tsx:222` 戻る口         | `C-native-disabled`  | 素の `<button>` のまま        | accent の線と `--surface-accent` の地はどの variant にも当たらない（ADR 0170 論点 3 と同じ扱い）                                           |
| `presentational-pending-ask-card.tsx:53` | `C-dialog-no-return` | `Button` の `ghost`・`dialog` | 静かな字の口（ADR 0170 論点 1 の `C-quiet-text` と同じ）                                                                                   |
| `presentational-pending-ask-card.tsx:83` | `C-dialog-no-return` | `Button` の `ghost`・`dialog` | 同上                                                                                                                                       |
| `draft-sort-panel.tsx:131`               | `C-radio-choice`     | `SegmentedControl`（`tone`）  | 論点 3                                                                                                                                     |

素のまま残す戻る口も、分類の型（最初に落ちた観点）は変えず、分類表の型の台帳の行き先に書く。

## 利用者から見える変化

| 場所                                                         | 今                                                                   | 寄せたあと                                                                                     |
| ------------------------------------------------------------ | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 会話の一覧のピン・戻る口が押せないとき                       | Tab で飛ばす                                                         | Tab で止まり、ピンは器が現れて理由の `title` が読める                                          |
| 使用量の「もう一度見てもらう」・提案の主ボタンが押せないとき | Tab で飛ばす。主ボタンは理由を持たない                               | Tab で止まり、理由の `title` が読める（主ボタンにも同じ理由が付く）                            |
| 答え待ちのカードの「詳しく」「ほか n」                       | WebKit で押して開き Esc で閉じると、フォーカスが `body` に落ちる     | どのブラウザでも押した口へ戻る。休止は `--ink` の medium の字、触れると灰の地が乗る（`ghost`） |
| ドラフトの仕分け                                             | 3つとも Tab で止まり、矢印は効かない。フォーカスの輪は縦線だけ見える | 選んだ札だけが Tab で止まり、矢印で選び直す。フォーカスの輪は Astryx のまま全周が見える        |
| ドラフトの仕分けの「あとで」を選んだ形                       | `--surface-raised` の地と `--ink` の字                               | Astryx の選んだ札の顔                                                                          |

変わらないもの: 役・アクセシブルネーム（0052 論点 7）。仕分けの「計画」「却下」を選んだ形の意味の色とチェックの印。板の閉じ方と、閉じたあと押した口へ戻すという板の正典。

## 影響

- `src/browser/components/ui/segmented-control/segmented-control.tsx` の `SegmentItem` に `tone` が増え、`segmented-control.module.css` に `tone` ごとの選んだ札の規則が増える
- `UsageProposalCard` の props の `disabled: boolean` が `blockedReason?: string` になる
- `src/browser/features/task-board/components/draft-sort-sheet.module.css` の択一の規則（`draft-sort-group`・`-button`・`-plan`・`-drop`・`-later`・`-on`・`-check`）が消える
- `report-outline.module.css` の `.outline-session-action` は、`Button` に渡す箱と、素のまま残す戻る口の顔に分かれ、`:disabled` の規則が `[aria-disabled="true"]` になる
- 件数の台帳 `raw-button` が、寄せた6箇所の分だけ下がる
- 分類表（`docs/research/raw-button-classification.md`）の型の台帳の3型の行き先を、この ADR に合わせる
