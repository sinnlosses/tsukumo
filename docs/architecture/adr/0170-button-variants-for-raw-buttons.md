# `ui/Button` の variant に `outline`・`text-link`・`fold-head` を足し、押された状態の見た目を `ToggleButton` へ渡す（2026-12-24）

ステータス: 採用

**`components/ui/` の外の素の `<button>` のうち、属性は `ui/Button` で出せるのに見た目が合わなかった4型 26 箇所を、型ごとに利用者が選んだ方針で `Button` へ移す。静かな字の型は見た目を変えて `ghost` に寄せる。枠つき・字のリンク・畳みの見出しの3型は、`Button` の variant に `outline`・`text-link`・`fold-head` を足して今の見た目を保つ。押された状態を持つボタンは今までどおり `ToggleButton` で描き、`Button` が variant の名前を `data-button-variant` で渡して、テーマが同じ見た目を当てる。`size` の意味と、`className` は置き方と箱だけという `ButtonProps` の契約は変えない。**

この ADR は ADR 0053 論点 3（tsukumo が意味で分けている区別に Astryx の variant が無いときは、テーマの上書きと型の拡張で足す）を、素の `<button>` の移行に当てはめる。ADR 0052・0053 の決定は覆さない。0053 の未決 6 で 27 語を5語へ統合したとき `secondary`・`ghost` へ寄せた呼び出し側は戻さない。`outline` は、そのとき `secondary` へ統合した旧い語と同じ綴りだが、今度は 1px の枠を描く別の variant になる。

見本は `docs/history/mockup/button-face-2026-12-24/compare.html`（型ごとに今・(i)・(ii) を広い幅と狭い幅で撮り、休止・hover・フォーカスの輪と、押された状態を持つものは押した形も並べた）。言葉と見本が食い違ったら見本が勝つ。ただし論点 2 の表が値を決めた `outline` の線と字は表が勝つ（見本の `variant:outline` は線 `--rule`・字 `--ink-soft` で撮った。押された状態と1つの定数にするため `--rule-control`・`--ink` に改めた）。分類の記録は `docs/research/raw-button-classification.md`。

## 何が困っていたか

- Astryx の `Button` は variant によらず、字の太さ medium・`white-space: nowrap` と省略・hover と押したときの重ね塗り（`background-image`）・`:active` の縮みを足す。どの variant も 1px の枠を持たない
- `Button` は `pressed` が `"none"` 以外のとき `ToggleButton` を描き、`ToggleButton` は variant を受けず `ghost` で描く。押された状態を枠の色で示す箇所には、variant を足しても見た目が届かない
- `Button` の `size` は Astryx の高さ（`sm`・`md`・`lg`）にだけ写り、字はどの size でも Astryx の `--text-label-size`（14px、768px 未満は 13px）になる。今の4型は `--font-label`（12px）などで描いている
- Astryx は size ごとに高さを固定する（`sm` は 28px）。字のリンク（24px）と畳みの見出し（26px）はそれより低い

## 論点 1: 型ごとの方針

**採る（利用者の決定）:**

| 型             | 箇所 | 方針                    | 受け入れる変化                                                                   |
| -------------- | ---- | ----------------------- | -------------------------------------------------------------------------------- |
| `C-outlined`   | 12   | (ii) `outline` を足す   | 線と字の色が1つにそろう（論点 2）                                                |
| `C-quiet-text` | 9    | (i) `ghost` に寄せる    | 休止の字が `--ink-quiet` などから `--ink` の medium になり、触れると灰の地が乗る |
| `C-text-link`  | 3    | (ii) `text-link` を足す | 触れると下線が付く（「見本をもう一度」は今は変わらない）                         |
| `C-fold-head`  | 2    | (ii) `fold-head` を足す | 触れたときの地が ink 7% から `--surface-raised` に変わる                         |

理由:

- 枠つき（並ぶボタンの境目）・字のリンク（文の中のボタン）・畳みの見出し（並ぶ見出しの1つ）は、(i) にすると役の読み取りが崩れる。枠が消えると境目が見えず、字のリンクに地が乗ると文から浮いたボタンに見え、畳みの見出しは並ぶ見出しと字の太さがそろわない。意味の区別とみて variant を足す
- 静かな字は `ghost` との違いが字の濃さと hover の地だけで、9 箇所中5箇所の絵だけのボタンは Astryx の閉じるボタンと同じ見た目にそろう。見た目だけの区別とみて落とす（0053 論点 3）
- 絵だけのボタンも `Button` の `ghost`（`ariaLabel` と絵の子）で描き、`SmallIconButton` には替えない。`SmallIconButton` は tooltip を足すので、振る舞いが変わる

採らなかった案:

- 全型を (i): 上の理由
- 全型を素のまま残す: 置き換えが 0 件のままで、26 箇所の CSS Modules が `ui/` の外に見た目を持ち続ける
- 静かな字の variant（見本の仮名 `quiet`）を足す: 見た目だけの区別になる

## 論点 2: 足す variant の名前と見た目

**採る: `ButtonVariant` に `outline`・`text-link`・`fold-head` を足す。** 見た目はテーマの上書き（`src/browser/components/ui/theme-root/tsukumo-button-override.ts` の `variant:warning` と同じ足し方）に書き、型は組み立て物の `ButtonVariantMap` の拡張に乗る。

持ち場:

| 持つもの                      | 中身                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------- |
| variant（テーマ）             | 地・枠・字の色・字の太さの扱い・hover・押された状態の印                                                   |
| `className`（呼び出し側の箱） | 高さ・余白・角丸・幅と、中身の並び（置き方）                                                              |
| 字の大きさ                    | 足した variant は受け継ぐ（`fold-head` だけが見出しの字を持つ）。違う段が要るときは中身の `Text` が決める |
| 1行で省略する字               | 中身の要素（`span` など）の `className`。`Button` 自身の `white-space` は書かない                         |

| variant     | 地   | 枠                   | 字                             | 字の段                                      | hover                                                                                                  | 押された状態の印               | `className` で渡すもの                              |
| ----------- | ---- | -------------------- | ------------------------------ | ------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------ | --------------------------------------------------- |
| `outline`   | 透明 | 1px `--rule-control` | `--ink`                        | 大きさ・太さ・行の高さを受け継ぐ            | 線を `--accent`                                                                                        | `--accent` の線と内側 1px の影 | 最小の高さ（44px など）・余白・角丸・幅・中身の並び |
| `text-link` | 透明 | なし                 | `--accent`                     | 受け継ぐ。折り返す（`white-space: normal`） | 下線                                                                                                   | 持たない                       | `height: auto`・余白 0・最小の高さ 24px             |
| `fold-head` | 透明 | なし                 | `--ink-soft`、hover で `--ink` | `--font-label`・600・字間 0.02em。左寄せ    | 地を `--surface-raised`（`docs/architecture/screen-design/design-token.md` 13.18「開いて閉じるもの」） | 持たない                       | `height: auto`・最小の高さ 26px・幅いっぱい         |

- 足した3つの variant は、Astryx の hover と押したときの重ね塗り（`background-image`）を `none` で打ち消し、字の太さ medium を `inherit` にする（`fold-head` は 600）。見本で効くと確かめた。`:active` の縮みとフォーカスの輪は Astryx のまま
- 押された状態を持つボタンは今までどおり `ToggleButton` で描く（0052 論点 6 の対応表）。`Button` は `ToggleButton` に `data-button-variant={variant}` を渡し、テーマの `toggle-button` が `:is([data-button-variant="outline"])` で同じ見た目を当てる。`outline` の見た目は1つの定数にし、`button["variant:outline"]` と `toggle-button` の両方から読む（定義を2か所に写さない）
- `data-button-variant` は押された状態を持つボタンに variant によらず付ける。`secondary`・`ghost` のトグルボタンにも付くが、当てる規則が無いので見た目は変わらない
- `ToggleButton` が押された状態の字を太くする（semibold）のは外さない。色に頼らない押された状態の印になり（WCAG 1.4.1）、幅の予約で配置は動かない。利用者は押した形の見本を見て (ii) を選んだ
- `size` は今までどおり Astryx の高さの既定を選ぶだけにする。字の大きさを `className` で渡さない
- 見本の仮名は改めた。`link` は `text-link`、`fold` は `fold-head`、`data-face` は `data-button-variant` にした。`quiet` は足さない。見本の HTML は撮ったときの記録なので直さない

名前の理由:

- `text-link`・`fold-head` は分類の型名（`C-text-link`・`C-fold-head`）とそろい、語から意味が読める。`outline` は Material・shadcn の通名
- `data-face` の `face` は、用語集でキャラクターの顔の絵の英語識別子（`docs/glossary/character.md`「顔」）。`data-variant` は Astryx の `Button` が自分で書く属性と重なる

枠つきの型のうち `outline` に当てない箇所:

| 箇所                                                         | 今                                       | 当てる variant                                        | 理由                                                                                     |
| ------------------------------------------------------------ | ---------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `presentational-turn-status.tsx:97` 作業を中断する           | 1px `--state-ng` の線と字                | `destructive`                                         | 枠だけでは赤が消える。0053 未決 6 の対応（`outline-hover-danger` → `destructive`）が前例 |
| `presentational-pending-ask-card.tsx:126`・`:251` 答えを送る | `--state-warn` の塗り・`--ground` の 700 | `warning`                                             | 同じ前例（`solid-warn` → `warning`）。塗りの濃さは落ちる                                 |
| `presentational-pending-ask-card.tsx:308` 選択肢で答える     | おすすめだけ `--state-warn` の塗り       | おすすめのとき `warning`、ほかは `outline`            | 同上                                                                                     |
| `presentational-pending-ask-card.tsx:207` 選ぶ・外す         | 選ぶと warn の線                         | `outline`（押された状態の印は `--accent`）            | 見本の表で利用者が見た当て方                                                             |
| `report-head.tsx:116` タスクの ID                            | 1px `--rule-soft`・等幅の `--ink-soft`   | `outline`。等幅と `--ink-soft` は中身の `Text` で持つ | 字の組みは中身の `Text` が持てる                                                         |

使用量の見直しの3箇所（`usage-review-card.tsx:163`・`usage-proposal-card.tsx:134`・`:246`）は、画面固有の `--usage-*` の線と字を `outline`・`ghost` のトークンへ丸める。`docs/architecture/browser/bundle-style-component.md` の「段に乗らない値も丸めない」の既定から外れる決定で、置き換えの課題が前後を撮って確かめる。

採らなかった案:

| 案                                                                                                       | 採らなかった理由                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `size` に字の段を持たせ、足した variant の押された状態は Astryx の `Button` に `aria-pressed` を直に渡す | 同じ props の意味が variant で変わる（`size` が高さだけか、高さと字か）。押された状態の描き方が2通りになる。内側の影だけの印は forced-colors で消え、押された状態と押されていない状態が同じに見える |
| 押された状態の字の太さを外す                                                                             | 色に頼らない印が無くなる                                                                                                                                                                            |
| 枠つきの線と字の色を箇所ごとに残す                                                                       | 線5種・字6種の組み合わせごとに variant が要る。`className` に色を書くと `ButtonProps` の契約から外れる                                                                                              |

## 論点 3: 属性で落ちた型の箇所の当て方

**採る: 属性（分類の観点 (2)）で落ちた 16 箇所は、`Button` の受け口を拡張する後段の課題で、今の見た目が当たる variant に寄せる。どの variant にも当たらない箇所は受け口を広げても素の `<button>` のまま残し、行全体のボタンは一覧の行のボタンの部品の課題へ移す。**

| 箇所                                 | 型                    | 当たる見た目                                                                       | 扱い                         |
| ------------------------------------ | --------------------- | ---------------------------------------------------------------------------------- | ---------------------------- |
| `task-list.tsx:127`                  | `C-expander-controls` | `ghost`（開いたときの ink 10% の地は落ちる）                                       | `disclosure` の拡張で寄せる  |
| `task-board-filter-bar.tsx:44`       | `C-expander-controls` | `ghost`（同上）                                                                    | `disclosure` の拡張で寄せる  |
| `room-row.tsx:123`                   | `C-expander-controls` | 当たらない（高さ 14px・吹き出しへ溶ける帯・accent の小さな字）                     | 素のまま残す                 |
| `nav-drawer.tsx:36`                  | `C-dialog-expanded`   | `outline`（絵だけ）                                                                | `disclosure` の拡張で寄せる  |
| `screen-nav-session-tag.tsx:63`      | `C-dialog-expanded`   | 当たらない（休止は透明の枠、触れる・開くと accent の線と `--surface-accent` の地） | 素のまま残す                 |
| `session-outline.tsx:90`             | `C-event-opener`      | 行全体のボタン                                                                     | 一覧の行のボタンの部品へ移す |
| `presentational-work-strip.tsx:433`  | `C-popup-anchor`      | 当たらない（進み具合の区間）                                                       | 素のまま残す                 |
| `phone-composer-box.tsx:70`          | `C-popup-anchor`      | `outline`（絵だけ）                                                                | `popover` の拡張で寄せる     |
| `settings-nav-chip.tsx:39`           | `C-popup-anchor`      | `outline`                                                                          | `popover` の拡張で寄せる     |
| `presentational-turn-status.tsx:106` | `C-autofocus`         | `outline`                                                                          | 受け口の拡張で寄せる         |
| `phone-composer-box.tsx:109`・`:117` | `C-autofocus`         | 行全体のボタン                                                                     | 一覧の行のボタンの部品へ移す |
| `usage-card.tsx:19`                  | `C-usage-busy`        | `outline`（`--panel-glass` の地は落ちる）                                          | 受け口の拡張で寄せる         |
| `usage-meter.tsx:23`                 | `C-usage-busy`        | `ghost`（中の目盛りが崩れたら素のまま）                                            | 受け口の拡張で寄せる         |
| `ability-list.tsx:25`                | `C-data-attr`         | 行全体のボタン                                                                     | 一覧の行のボタンの部品へ移す |
| `lantern-calendar.tsx:189`           | `C-data-attr`         | 当たらない（暦の日の升）                                                           | 素のまま残す                 |

数: `outline` 5・`ghost` 3・一覧の行のボタンの部品へ移す 4・素のまま残す 4。

- 素のまま残す4箇所は、分類の型（最初に落ちた観点）を変えず、分類表の型の台帳の行き先に書く
- `usage-card.tsx:19` は `aria-haspopup` を付けずにフォーカスの戻り先を預ける。同じ形の `session-outline.tsx:90` が一覧の行のボタンの部品へ移るので、この形を `Button` に足すのは受け口の拡張の課題になる

## 論点 4: 実装の切り方

| 順  | 中身                                                      | 箇所                             | 呼び出し側のファイル |
| --- | --------------------------------------------------------- | -------------------------------- | -------------------- |
| 1   | 静かな字の9箇所を `ghost` に寄せる                        | `C-quiet-text` 9                 | 7                    |
| 2   | `text-link` と `fold-head` を足し、5箇所を寄せる          | `C-text-link` 3・`C-fold-head` 2 | 5                    |
| 3   | `outline` と `data-button-variant` を足し、7箇所を寄せる  | `C-outlined` 7                   | 7                    |
| 4   | 答え待ちのカードの5箇所を `outline` と `warning` に寄せる | `C-outlined` 5                   | 1                    |

- 直列にする。テーマの定義と組み立て物（`built/`）・`ButtonVariant`・見本帳の `BUTTON_VARIANTS`・件数の台帳 `raw-button`・E2E の期待値（`test/e2e/expected/`）を全件が書くので、並べると衝突する
- 語彙を足さない置き換え（1）を先にする。variant ごとに「足す」と「呼び出し側を寄せる」を同じ件にし、使われない variant だけを足す件を作らない
- 答え待ちのカードは1ファイルに5箇所と例外2つ（`warning`・`--accent` の印）が集まるので分ける
- 属性で落ちた箇所を寄せる後段の課題（`disclosure`・`popover`・受け口の拡張）は、`outline` を足す件（3）のあとにする

## 利用者から見える変化

| 場所                                                                     | 今                                                                        | 寄せたあと                                                              |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 静かな字のボタン（設定の閉じる・歯車・既定に戻す・作業先の絞り込みなど） | `--ink-quiet` などの字。触れると字だけ明るくなるか、変わらない            | `--ink` の medium の字。触れると角丸の灰の地が乗る                      |
| 枠つきのボタン                                                           | 線は `--rule`・`--rule-control`・`--rule-soft`・`--usage-rule`、字は6通り | 線は `--rule-control`、字は `--ink`（弱い字は中身の `Text` の色で残す） |
| 押された状態の枠つき（レポートの選択肢・テーマの選択・答え待ちの選択肢） | accent の線（答え待ちは warn の線）                                       | accent の線と内側 1px の影。中身の字が semibold になる                  |
| 作業を中断する                                                           | 1px の `--state-ng` の線と字                                              | `destructive` の塗り                                                    |
| 答え待ちのカードのおすすめと「答えを送る」                               | `--state-warn` の塗りと `--ground` の 700                                 | `warning` の淡い塗りと `--state-warn` の字                              |
| 字のリンク（「見本をもう一度」・ハブの部屋の名前・人格の記憶の行）       | accent・`inherit`・`--ink` の字                                           | `--accent` の字。触れると下線                                           |
| 畳みの見出し（タスクの「済み」・索引に無い記憶）                         | 触れると ink 7% の地                                                      | 触れると `--surface-raised` の地                                        |

変わらないもの: 役・アクセシブルネーム・状態の aria（0052 論点 7）。押せる大きさの下限 24x24。フォーカスの輪の色と太さ。

## 未決

1. 「仕分ける」の2箇所（`task-list.tsx:127`・`task-board-filter-bar.tsx:44`）が `ghost` で開いたときの地を落とすこと。`ghost` に `[aria-expanded="true"]` の地を足すと、今 `expander`・`popover` で描く `Button` の見た目も変わる
2. `usage-card.tsx:19` の `--panel-glass` の地を落として `outline` にすること

どちらも、寄せる後段の課題が変更の前後を撮って確かめる。保てないと分かったら素のまま残し、分類表に理由を書く。

## 影響

- `src/browser/components/ui/button/button.tsx` の `ButtonVariant` が8語になり、押された状態のとき `ToggleButton` に `data-button-variant` を渡す
- `tsukumo-button-override.ts` に3つの variant と `toggle-button` の上書きが増え、組み立て物（`built/`）と見本帳の `BUTTON_VARIANTS` が追従する
- E2E の DOM の写し（`test/e2e/expected/`）のトグルボタンに `data-button-variant` が出る
- 件数の台帳 `raw-button` が、置き換えた箇所の分だけ下がる
- `docs/architecture/browser/bundle-style-component.md` の `Button` の項から、タスクの ID と件数のチップを「`Button` にしない」の例から外し、足した variant で描く箇所を書く
- 分類表（`docs/research/raw-button-classification.md`）の型の台帳の行き先を、この ADR に合わせる
