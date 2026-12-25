# 一覧の行を押す素の `<button>` をラッパー部品 `RowButton` にまとめ、触れたときの地とフォーカスの輪だけを部品が持つ（2026-12-25）

ステータス: 採用

**`components/ui/` の外で一覧の行そのものを押す素の `<button>` 18 箇所（13 ファイル）を、`ui/` の中に素の `<button>` を持つラッパー部品 `RowButton` の1つにまとめる。部品は押せない（`aria-disabled` の1通り）・閉じた面の戻り先・開閉の aria の規則を持ち、呼ぶ側は行の事実（押せるか・何を開くか・触れたときの地をどこが塗るか）だけを渡す。見た目は、触れたときの地（`--surface-raised`）と内側 2px のフォーカスの輪だけを部品が持ち、休みの見た目・現在地の印・開いた形・選んだ形・行ごとの状態の地は呼ぶ側の `className` が今のまま持つ。役・アクセシブルネーム・状態の aria は変えない。**

この ADR は ADR 0052 論点 7（役・アクセシブルネーム・状態の aria を保つ）を一覧の行に当て、ADR 0170 論点 3 が一覧の行のボタンの部品へ移した4箇所（`session-outline.tsx:90`・`phone-composer-box.tsx:109`・`:117`・`ability-list.tsx:25`）を引き取り、ADR 0171 論点 1（押せないは `aria-disabled` の1通り）を行のボタンにも当てる。0052・0053・0170・0171 の決定は覆さない。ただし部品の CSS Modules が触れたときの地と輪の色を持つのは、ADR 0053 論点 3「`ui/` の部品の CSS Modules に書いてよいのは、置き場所・寸法のように Astryx の props に口が無い配置だけ」の例外になる（論点 3）。

見本は `docs/history/mockup/row-button-2026-12-24/compare.html`（今の 18 箇所を広い 1400x900 と狭い 390x844 で、休み・hover・フォーカスの輪と、持つものは現在地・選んだ形・開いた形・押せない形を撮り、代表の5行を今・(i)・(ii)・(iii) の4形で並べた）。言葉と見本が食い違ったら見本が勝つ。ただし論点 2 の props の形は、見本の「論点 2 props の案」（属性を写すだけの仮の形）でなくこの ADR が勝つ。分類の記録は `docs/research/raw-button-classification.md`。

## 何が困っていたか

分類で、一覧の行そのものを押す素の `<button>` は次の6型 18 箇所になり、どれも `ui/` の部品では今のまま表せなかった。うち4箇所は、属性で落ちた型のうち行全体のボタンとして ADR 0170 論点 3 がここへ移したもの。

| 型               | 箇所                                      | `ui/` で表せない理由                                                                                                                         |
| ---------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `C-row-current`  | 7                                         | `aria-current`（`true`・`location`・`page`）を `Button` で出せない。多くは `data-*` も持つ                                                   |
| `C-whole-row`    | 5                                         | 幅いっぱい・左寄せで、中に2行の字や印を並べる。`Button` は中身を中央寄せ・`nowrap`・medium の1つの span で包むので、2行が1行に潰れる         |
| `C-row-sheet`    | 2                                         | `aria-selected`、開いたときだけの `aria-controls`、`ref`（`scrollIntoNearest`）、`event` を使う `onClick` を出せない                         |
| `C-event-opener` | 1（`session-outline.tsx:90`）             | 幅いっぱい・`--ink-quiet` の `--font-action`・hover で `--surface-accent`。`aria-haspopup` を持たずに `event` で `focusPressedOpener` を呼ぶ |
| `C-autofocus`    | 2（`phone-composer-box.tsx:109`・`:117`） | 高さ 44px・左寄せ・`--ink` の `--font-subheading`。素の `autoFocus` を持ち、`:109` は素の `disabled` も持つ                                  |
| `C-data-attr`    | 1（`ability-list.tsx:25`）                | 幅いっぱい・透明・hover で ink 6%・印つきは金の地。`data-bookmark` で見た目を替える                                                          |

- `Button` を広げると、中身の受け口（左寄せ・複数行）と行の状態（現在地・選択）まで `Button` の語彙に入る。`C-whole-row` の代表（設定の検索の結果）を `Button` に寄せて撮ると、高さが 60.78px から 36px に縮み、狭い幅では説明が「…」で切れた
- 触れたときの地は 18 箇所で 8 通り（`--rule-quiet`・accent 12%・ink 6%・`--surface-accent` など）あり、どれも「この行を押せる」としか言っていない
- フォーカスの輪は、タスクの詳しい面の依存の行（`task-detail.tsx:234`）では Astryx の `Card` の `overflow: clip` に切られて見えず、目次の列の3行では上と角が切れる。ハブの部屋の行（`room-row.tsx:55`）は、ハブが `page-base.css` を読まないのでブラウザ既定の青の輪になる

位置は 2026-12-25 の main（`f5a3e1811`）で、13 ファイルの `<button` の行番号が分類表の箇所の表と一致した。

## 論点 1: 部品の中身

**採る: Astryx の `ListItem`・`Item` では包まず、`ui/` の中で素の `<button>` を持つラッパー部品 `RowButton`（`src/browser/components/ui/row-button/` に置く `row-button.tsx`）にする。** `ui/` の中の素の `<button>` は `ui/option-menu/option-menu.tsx`（`DropdownMenu` の口）・`ui/search-field/search-field.tsx`（語を消す口）に続いて3件目になる。

理由（見本の「論点 1 部品の中身」の表）:

- `Item` は `onClick` を渡すと行の上に見えない `<button>` を重ね、そのボタンに渡るのは `onClick`・`aria-current`・`aria-disabled`（`isDisabled`）だけ。`aria-label`・`title`・`id`・`tabIndex`・`aria-expanded`・`aria-controls`・`aria-selected`・`aria-pressed`・`data-*`・`autoFocus`・`onKeyDown`・呼ぶ側の `ref` は根の `div`・`li` に乗る
- `startContent`・`endContent`（印・件数・時刻）は見えないボタンの外になるので、`presentational-report-outline.tsx:256`・`turn-list.tsx:71` の読み上げの名前「結果: 題」が題だけになり、`getByRole("button", { name })` が当たらなくなる
- 止まり場所の `id`・`tabIndex` と、`scrollIntoNearest`・`session-outline.tsx:140` の面の位置合わせが使う `ref` がボタンを指さなくなる

採らなかった案:

| 案                                                                                                  | 採らなかった理由                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Item` の `onClick`（見えないボタン）                                                               | 上の理由。役は保てるが、読み上げの名前・状態の aria・止まり場所・`ref` を保てない                                                                                                                                                                                                            |
| `Item` の委譲の形（`interactiveRef`。呼ぶ側が描いた素の `<button>` へ行の押下を渡す）               | 属性は保てるが、`Item` の密度ごとの縦の余白・内側の字下げ・`label` の字の大きさが加わり、今の高さ（タスクの行 50px・目次の行 36.4px・設定の面 36px など）を箇所ごとに打ち消すことになる。根が1段増えて E2E の DOM の期待値の形が変わる。Astryx の `focusWithin` の輪とボタン自身の輪が重なる |
| `Button` を広げる                                                                                   | 中身の受け口と行の状態が `Button` の語彙に入る（上の「何が困っていたか」）                                                                                                                                                                                                                   |
| `ui/clickable-card` の前例（描く前に見えないボタンへ `aria-pressed` を書き込む）を9つの属性に広げる | 描いたあとの DOM を部品が書き換える形が属性の数だけ増え、どの属性がどこに乗るかを読み手が追えない                                                                                                                                                                                            |

## 論点 2: props

**採る: 部品は属性の受け渡しに加えて、押せないの扱い・閉じた面の戻り先の記録・開閉の aria の規則・触れたときの地の持ち主を持つ。呼ぶ側の `onClick` は `Button` と同じ `() => void` にする。**

```ts
type RowButtonHover = "self" | "container"

type RowButtonDisclosure =
  | { readonly kind: "expander"; readonly expanded: boolean }
  | { readonly kind: "sheet"; readonly expanded: boolean; readonly controls: string }
  | { readonly kind: "opener" }

export type RowButtonProps = {
  readonly children: ReactNode
  readonly className: string
  readonly hover: RowButtonHover
  readonly onClick: () => void
  readonly disabled?: boolean
  readonly disclosure?: RowButtonDisclosure
  readonly current?: boolean | "location" | "page"
  readonly selected?: boolean
  readonly pressed?: boolean
  readonly autoFocus?: boolean
  readonly buttonRef?: Ref<HTMLButtonElement>
  readonly onKeyDown?: (event: KeyboardEvent<HTMLButtonElement>) => void
  readonly id?: string
  readonly tabIndex?: 0 | -1
  readonly ariaLabel?: string
  readonly title?: string
  readonly attributes?: Readonly<Record<`data-${string}`, string>>
}
```

| 欄           | 出すもの・振る舞い                                                                                                                                                                                   |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `children`   | 行の中身。並び（2行・格子・右端の印）は `className` が組む                                                                                                                                           |
| `className`  | 箱（高さ・余白・中身の並び）と字、休みと状態の地と印（論点 3）                                                                                                                                       |
| `hover`      | 触れたときの地の持ち主。`self` は部品が層を出し、`container` は兄弟のボタンを含む器が塗るので部品は層を出さない                                                                                      |
| `onClick`    | 押したときの処理                                                                                                                                                                                     |
| `disabled`   | `aria-disabled` の1通り（値のまま出し、`false` は `"false"`）。フォーカスは残り、`onClick` を呼ばず、触れたときの層を出さない                                                                        |
| `disclosure` | `expander` は `aria-expanded` だけで、開く面は呼ぶ側が `buttonRef` に結ぶ。`sheet` は横の板を開く行で、`aria-expanded` と、開いているあいだだけ `aria-controls`。`opener` は aria を持たずに面を開く |
| `current`    | `aria-current`。値のまま出す（`false` は `"false"`）                                                                                                                                                 |
| `selected`   | `aria-selected`。`true` のときだけ出す（↑↓ で選んでいる行）                                                                                                                                          |
| `pressed`    | `aria-pressed`（ハブの開いた部屋）                                                                                                                                                                   |
| `autoFocus`  | 素の `autoFocus`。`Dialog` の外の添えるシートでも効く。`Button` の `hasAutoFocus`（Astryx の `Dialog` が読む `data-autofocus`）と働きが違うので名前を分ける                                          |
| `attributes` | `<button>` へそのまま載せる `data-*`。部品は自分から `data-*` を足さない（E2E の DOM の期待値は `data-*` と `aria-*` を記録している）                                                                |

- 押したときの順は、`disabled` なら何もしない → `disclosure` が `sheet`・`opener` なら `focusPressedOpener(event.currentTarget)`（`src/browser/utils/focus-return.ts`）→ `onClick()`。`Button` の押下と同じ順で、閉じた面の戻り先を部品が記録する
- 必須は `children`・`className`・`hover`・`onClick`。`hover` は見た目の軸なので必須にする（`docs/architecture/browser/bundle-style-component.md`「props はすべて必須」）。ほかの欄は、無いことが「その属性を付けない」と同じなので省略可にする
- `Button` が `disabled`・`disclosure` を必須にしているのとは違える。18 箇所のうち押せないを持つのは3、開閉を持つのは4で、残りの行に `disabled={false}`・`disclosure={{ kind: "none" }}` を書かせても、呼び出しを読んで分かることが増えずに字だけが増える。`disclosure` の「無い」は省略の1通りにし、`kind: "none"` を持たない
- `attributes` の名前と形は `ui/disclosure/disclosure.tsx` の `attributes` にそろえる（`Button` に `data-*` を足す課題も同じ形にする）
- ↑↓ で選んだ行を見せる `scrollIntoNearest` は部品に入れない。同じ関数が表の行と会話の切り替えにもあり、選んだ行を見せるのは一覧の振る舞いなので、呼ぶ側が `buttonRef` で行を受けて呼ぶ

押せないとき:

- ADR 0171 論点 1 を行のボタンにも当て、素の `disabled` の欄を作らない。押せないあいだも Tab で止まり、理由は `title` か行の字で読める
- 今は素の `disabled` で Tab から外れる2箇所が変わる。キャラクターの選択肢（`screen-nav-character-picker.tsx:83`）は理由の `title` が読めるようになる。添えるシートの「ファイルを添える」（`phone-composer-box.tsx:109`）は、上限に達したあいだも Tab で止まり、行の字「添付は2件まで（外すと添えられる）」が読める。初期フォーカスは今のまま次の行（`:117`）に置く
- 会話の行（`session-outline.tsx:140`）が自分で組んでいた `aria-disabled` と `onClick` の中の `if (!blocked)` は、部品の `disabled` に移る

採らなかった案:

| 案                                                                                                                                                   | 採らなかった理由                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 属性を写すだけの形（見本の「論点 2 props の案」。`onClick(event)`・素の `disabled` と `ariaDisabled` の2つ・`disclosure.controls` は省略可・`data`） | 押せないが2通りになり、`aria-disabled` の押下を止めるのは呼ぶ側に残る。`focusPressedOpener` を3箇所（`auto-memory-row.tsx:29`・`task-item.tsx:40`・`session-outline.tsx:90`）が書き、書き忘れても型が通る（WebKit で押して開き Esc で閉じるとフォーカスが `body` に落ちる種類の不具合。ADR 0171 論点 2）。開いているときだけ `aria-controls` を渡す規則も呼ぶ側が守る。器が塗る触れたときの地を表せず、部品の層と器の地が二重になる |
| 素の `disabled` の欄を残す                                                                                                                           | ADR 0171 論点 1 と `bundle-style-component.md` の `Button` の項（押せないは `aria-disabled` の1通り）と食い違い、`ui/` の中で押せないの出し方が2通りになる                                                                                                                                                                                                                                                                          |

## 論点 3: 見た目

**採る（利用者の決定）: (iii) 触れたときと輪だけそろえる。触れたときの地は部品が `--surface-raised`（`docs/architecture/screen-design/design-token.md` 13.18「開いて閉じるもの」）の1通りで持ち、フォーカスの輪は内側の 2px の1通りにする。休みの見た目・現在地の印・開いた形・選んだ形・しおりの金の地・進行中の地は、呼ぶ側の `className` が今のまま持つ。**

部品の CSS（`row-button.module.css`）の持ち分:

| 規則                                                                                                                                                                                                                                     | 書き方                                                                                                                                                 | わけ                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 初期化（`width: 100%`・`text-align: start`・`margin: 0`・`padding: 0`・`border: 0`・`background: transparent`・`color` と `font` の継承・`cursor: pointer`、押せないとき `cursor: default`、`position: relative`・`isolation: isolate`） | `:where()` の中（詳細度0）                                                                                                                             | 呼ぶ側の箱と地が、読み込みの順によらず勝つ                                                                                                                                                                                                                                                      |
| 触れたときの層                                                                                                                                                                                                                           | `hover="self"` で押せる行の `:hover` の `::after` に `--surface-raised`（`inset: 0`・`border-radius: inherit`・`pointer-events: none`・`z-index: -1`） | ボタンが重ね合わせの文脈になるので、呼ぶ側の地の上・中身の下に重なる。`--surface-raised` は ink 10% の半透明で、金・進行中のグラデーション・開いた地の上に重ねられる。呼ぶ側は `background`・内側の `box-shadow`・`::before` を使い、18 箇所のどれも自分の `::after` を使っていないので競わない |
| フォーカスの輪                                                                                                                                                                                                                           | `:focus-visible` に `outline: 2px solid var(--accent)`・`outline-offset: -2px` を `:where()` の外に書く                                                | 部品の持ち物になり、呼ぶ側の class が `outline` を書くと `test/architecture/style.test.ts`「components/ui/ の部品の className」が落とす。ハブでも同じ輪になり、`overflow` の器の中でも切れない                                                                                                  |

- 呼ぶ側は、渡す class から `:hover` の地の規則と `:focus-visible` の規則を消す
- 触れたときの地をボタンでなく器（兄弟のボタンを含む行の箱）に塗る2箇所、ハブの部屋の行（`room-row.tsx:55`）と目次の会話の行（`session-outline.tsx:140`）は `hover="container"` にして部品の層を止め、器の `:hover` の地を `--surface-raised` にする。器の地を消すと、メニュー・ピン・戻るのボタンに触れているあいだ行の地が消える。部屋の行は今も `--surface-raised` で、会話の行は `--surface-accent` から変わる
- 状態の見た目は `aria-*`・`data-*` の属性選択子で当てる。`readonly className: string` の `ui/` の部品は、呼ぶ側の `className` が `styles["…"]` の字面と `??` だけでないと style.test が落とすので、今 `clsx` で足している状態の class 6つをやめる。`task-item-active`・`auto-memory-row-active` は `[aria-selected="true"]`、`nav-item-selected` は `[aria-current="page"]`、`task-item-doing`・`is-in-section`・`is-working` は `attributes` の `data-*` に移す（data 属性の名前は寄せる件が決める）。キャラクターの選択肢の `:disabled` の規則は `[aria-disabled="true"]` に移す
- 部品を足す件で、style.test に見張りを1本足す。`<RowButton className={…}>` に渡す class の `:hover` を含む規則に `background`・`background-color`・`background-image` を書かない。触れたときの地が8通りに割れた形へ戻らないよう、(iii) の1通りを検査で守る
- 部品の CSS Modules が触れたときの地と輪の色を持つのは、ADR 0053 論点 3 の例外になる。Astryx に当たる部品が無い（論点 1）ので、`typing-dot-list` と同じ種類の例外にする
- できるようになったことの行（`ability-list.tsx:25`）のしおりの金の地は画面固有の値（`--diary-gold`）で、`bundle-style-component.md`「画面固有の値を持つもの（`--usage-*`・`--diary-gold-*`）は部品を使わず」の既定から外れる。部品の持ち物（触れたときの層と輪）と呼ぶ側の地の property が重ならないので、行のボタンは呼ぶ側の `className` が画面固有の地を持ってよいとする

理由:

- 触れたときの地の8通りは意味の区別が無い見た目の違いなので、1つにそろえる（ADR 0053 論点 3「見た目だけの区別は落とす」）。値は design-token 13.18 の「触れると行の地を `--surface-raised` に上げる」
- 輪を内側にすると、今は切れて見えない2か所（タスクの詳しい面の依存の行・目次の列の3行）が見えるようになる。見本のスクリーンショットで確かめた
- 現在地・開いた・↑↓ で選んだ・中身の状態の地は、箇所ごとに意味が違う（目次の現在地は `location`、設定の面は `page`、横の板を開いた行、探す欄の選択、進行中、しおり）。1通りにすると、しおりと進行中の地が消えて印だけになり、一覧を拾い読みする手がかりが減る
- 休みの見た目はどの箇所も変わらず、変わるのは触れたときとフォーカスだけなので、寄せる件ごとの目視が軽い

採らなかった案:

- (i) すべてそろえる（触れたときの地・輪・現在地・開いた形・選んだ形を部品が1通りずつ持つ）: しおりの金と進行中の差し色の地が消える。目次のやり取りの現在地は群の灰の地の上に差し色の地が重なって2段になる。狭い幅のやり取りの一覧（`turn-list.tsx:71`）は作業中の行の地も `--surface-accent` なので、作業中と現在地が同じ地になる。現在地の印の5通り（片側の 3px の線・左の 2px の線・8px の点・1px の枠・太字だけ）をそろえるかは、意味ごとに決めてから別の課題で判断できる
- (ii) 行ごとに残す（部品は初期化と属性だけ）: 置き換えの差は 0 だが、触れたときの地の8通りと、切れて見えない輪が残る

## 論点 4: 実装の切り方

| 順  | 中身                                                                                | 箇所                                                                                                    | 手で直すファイル | 先に済ませる課題                                                                                     |
| --- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------- |
| 1   | `RowButton` を足し、タスクの一覧の行を寄せる                                        | `task-item.tsx:40`                                                                                      | 7                | なし                                                                                                 |
| 2   | 記憶・依存・日記の目次・できるようになったことの行を寄せる                          | `auto-memory-row.tsx:29`・`task-detail.tsx:234`・`toc.tsx:42`・`ability-list.tsx:25`                    | 8                | 1                                                                                                    |
| 3   | ハブの部屋の行と狭い幅のやり取りの一覧を寄せる                                      | `room-row.tsx:55`・`turn-list.tsx:71`                                                                   | 4                | 1                                                                                                    |
| 4   | キャラクターの選択肢と設定の面・検索の結果を寄せ、押せないを `aria-disabled` にする | `screen-nav-character-picker.tsx:83`・`settings-face-list.tsx:40`・`settings-search-result-list.tsx:52` | 6                | 1・静かな字の9箇所を `ghost` に寄せる課題（`settings-face-list.tsx:66` と `.nav-item` の規則を共有） |
| 5   | 添えるシートの3行を寄せ、押せないを `aria-disabled` にする                          | `phone-composer-box.tsx:109`・`:117`・`:124`                                                            | 3                | 1・`popover` に開く面の id を省ける形を足す課題（同じファイルの `:70`）                              |
| 6   | 目次の列のやり取り・レポート・見出し・会話の行を寄せる                              | `presentational-report-outline.tsx:256`・`:293`・`:310`・`session-outline.tsx:90`・`:140`               | 4                | 1・押せない4箇所を `aria-disabled` にそろえる課題（`session-outline.tsx` と `.outline-session-*`）   |

- 6件に分け、1件の手で直すファイルを 8 までに収める。1件目は部品・鏡のテスト（`test/browser/components/ui/row-button/` に置く `row-button.test.tsx`）・style.test の見張り・見本帳（`src/browser/components/app/design/ui-gallery.tsx` に `data-ui-part="row-button"` の群）と行1箇所に絞り、部品の形を1つの行で確かめてから広げる
- 2〜6件目は1件目のあと、手で直すファイルが重ならないので並べられる。外の課題を待つのは、同じ規則を書き合う3つ（`.nav-item`・`phone-composer-box.tsx`・`.outline-session-*`）だけ
- どの件も、分類表の寄せた行の行き先、件数の台帳 `raw-button`（`test/architecture/count-ledger/raw-button.json`。生成物なので `pnpm run format`）、E2E の期待値（`test/e2e/expected/`）を一緒に直す。台帳と期待値は生成物なので、載せ直して打ち直せば衝突が解ける（ADR 0171 論点 4 と同じ扱い）。直列にする理由にしない
- 素の `disabled` を見ているテスト2本（`composer.test.tsx`・`screen-nav.test.tsx` の `hasAttribute("disabled")`）は、寄せる件（5・4）が `aria-disabled` を見る形に直す

## 18 箇所の欄

属性の値は今と同じ。★は振る舞いか DOM が変わるところ。

| 箇所                                    | `hover`     | 欄                                                                                                                                                                           |
| --------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auto-memory-row.tsx:29`                | `self`      | `id`・`tabIndex`・`disclosure` の `sheet`（`AUTO_MEMORY_SHEET_DOM_ID`）・`selected`・`buttonRef`（選んだときだけ `scrollIntoNearest`）                                       |
| `task-item.tsx:40`                      | `self`      | 同上（`TASK_SHEET_DOM_ID`）。★進行中が `data-*` になり、data 属性が1つ増える                                                                                                 |
| `task-detail.tsx:234`                   | `self`      | なし                                                                                                                                                                         |
| `toc.tsx:42`                            | `self`      | なし                                                                                                                                                                         |
| `ability-list.tsx:25`                   | `self`      | `attributes` の `data-bookmark`（値は今と同じ `"true"`・`"false"`）                                                                                                          |
| `room-row.tsx:55`                       | `container` | `pressed`                                                                                                                                                                    |
| `phone-composer-box.tsx:109`            | `self`      | ★`disabled`（素の `disabled` から `aria-disabled` へ）・`autoFocus`。今は class が無いので、`form/composer.css` の `.phone-attach-sheet button` を class にする              |
| `phone-composer-box.tsx:117`            | `self`      | `autoFocus`                                                                                                                                                                  |
| `phone-composer-box.tsx:124`            | `self`      | なし                                                                                                                                                                         |
| `presentational-report-outline.tsx:256` | `self`      | `current`・`ariaLabel`・`title`・`attributes`（`data-outline-turn`・`data-result`）                                                                                          |
| `presentational-report-outline.tsx:293` | `self`      | `current`（`location`）・`title`・`attributes` の `data-level`                                                                                                               |
| `presentational-report-outline.tsx:310` | `self`      | 同上。★見出しのセクションの中を示す class が `data-*` になる                                                                                                                 |
| `session-outline.tsx:90`                | `self`      | `disclosure` の `opener`                                                                                                                                                     |
| `session-outline.tsx:140`               | `container` | `disabled`（今の `aria-disabled` と `if (!blocked)` を部品へ）・`current`・`disclosure` の `expander`・`title`・`buttonRef`・`onKeyDown`・`attributes` の `data-session-row` |
| `turn-list.tsx:71`                      | `self`      | `current`・`ariaLabel`・`attributes` の `data-result`。★作業中が `data-*` になる                                                                                             |
| `settings-search-result-list.tsx:52`    | `self`      | なし                                                                                                                                                                         |
| `screen-nav-character-picker.tsx:83`    | `self`      | `current`（boolean のまま）・`title`・★`disabled`（素の `disabled` から `aria-disabled` へ）                                                                                 |
| `settings-face-list.tsx:40`             | `self`      | `current`（`page`）・`title`                                                                                                                                                 |

## 利用者から見える変化

| 場所                                                                   | 今                                                                              | 寄せたあと                                      |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------- |
| 一覧の行に触れたとき                                                   | 8 通りの地（`--rule-quiet`・accent 12%・ink 6%・`--surface-accent` など）       | `--surface-raised` の地                         |
| 一覧の行のフォーカスの輪                                               | 外側の輪。タスクの依存の行は見えず、目次の列の3行は上と角が切れ、ハブは既定の青 | 内側 2px の accent の輪。どの器の中でも切れない |
| 目次の会話の行（`session-outline.tsx:140`）に触れたとき                | 器に `--surface-accent` の地                                                    | 器に `--surface-raised` の地                    |
| 添えるシートの3行・設定の面（`settings-face-list.tsx:40`）に触れたとき | 地は付かない（設定の面は字の色だけ変わる）                                      | `--surface-raised` の地が付く                   |
| 進行中のタスクの行・しおりの行に触れたとき                             | 進行中はグラデーションが消えて白 3.5% に替わり、しおりは金 16% の地             | グラデーションと金 10% の地の上に灰の層が重なる |
| 押せないキャラクターの選択肢・上限に達した「ファイルを添える」         | Tab で飛ばす                                                                    | Tab で止まり、理由の `title`・行の字が読める    |

変わらないもの: 役・アクセシブルネーム・状態の aria（0052 論点 7）。休みの見た目・現在地の印・開いた形・選んだ形・しおりと進行中の休みの地。行の高さ。

## 影響

- `src/browser/components/ui/row-button/` に `row-button.tsx`・`row-button.module.css` が増え、`test/browser/components/ui/row-button/` に鏡のテスト `row-button.test.tsx`、見本帳に群が増える
- `test/architecture/style.test.ts` に、`RowButton` に渡す class の `:hover` の地を拒む見張りが増える
- 状態の class 6つが属性選択子に替わり、E2E の DOM の写し（`test/e2e/expected/`）に data 属性が3箇所（進行中のタスク・今のセクションの中の見出し・作業中のやり取り）増え、2箇所の素の `disabled` が `aria-disabled` になる
- 件数の台帳 `raw-button` が、寄せた 18 箇所の分だけ下がる
- `docs/architecture/browser/bundle-style-component.md` の `Button` の項（一覧の行は `RowButton` で描く）と「画面固有の値を持つもの」の項（行のボタンの例外）が、この ADR を指す
- 分類表（`docs/research/raw-button-classification.md`）の型の台帳の行き先を、この ADR に合わせる
