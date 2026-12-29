# 左サイドバーの批評と、有名なアプリのサイドバーの作り（2026-12-29）

ステータス: 調査（今の画面の批評・計測と、公開された文書とソースを読んだ記録）。左サイドバーのリデザイン（ADR 0195）の根拠に使った。
責務: 今の左サイドバーの改善点を重さの順に場所と根拠つきで並べ、有名なアプリの行・見出し・印・操作・下端の作りと、tsukumo に当てはまる点・当てはまらない点を持つ。
読む時: 左サイドバーの行の形・字の大きさ・状態の見せ方・見出しや下端を変えるとき、その根拠を確認したいとき。
直す時: リデザインの実装が終わり、改善点の一覧が今の画面と合わなくなったとき。

見本は `docs/history/mockup/sidebar-ux-2026-12-29/compare.html`。設定の位置と追加の入口の比較は `docs/research/sidebar-app-survey-2026-12-28.md` にあり、ここでは扱わない。

## 結論

- 情報は足りているが、強弱が無い。どの行も差し色の吹き出しが最も目立ち、答え待ち・失敗・完了が同じ強さの中に埋まる
- 幅が 1700px までの窓では、既定の表示が 56px の列になる。この列に出る状態は答え待ちだけで、失敗と完了は見分けられない
- 同じ状態を1行で最大6回示している。重複を削れば、字を大きくしても見える件数は減らない見込み
- 最も近い手本は VS Code の Agents window。行は2段で、強い見せ方を利用者の対応が要る行だけに使う

## 今の画面の改善点

架空のセッション8件・プロジェクト3つを一時のホームで起動し、幅 1920・1440・390px で計測した。場所は `src/browser/components/frame/session-sidebar/` からの相対パス。
「計測」は DOM と画素の値、「コード」はソースの確認、「推定」は再現していない判断。重さは、大＝見つける・答える操作を誤らせるか妨げる、中＝読む時間か操作を増やす、小＝見た目の乱れ。

| 重さ | 改善点                                         | 場所                                       | 起きる困りごと                                                            | 根拠                                                                                                                             |
| ---- | ---------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 大   | 畳んだ列に失敗と完了が出ない                   | `components/session-dock.tsx`              | 列だけを見ていると、止まったセッションに気づかない                        | コード: 印は `awaiting-answer` だけ                                                                                              |
| 大   | 差し色が状態の色と競合する                     | `components/session-row/`                  | 作業中の行の橙の枠が、答え待ちの琥珀より明るい                            | 計測: 答え待ちの枠は地との比 3.8〜4.0、作業中の枠は 10.1〜10.6。最も近い差し色と琥珀の色差（ΔE2000）は 9.3                       |
| 大   | 完了と失敗へ移る手段と、見終わった印が無い     | `components/sidebar-head.tsx`              | 完了した行を毎回上から探し、見た行も同じ強さで残る                        | コード: 頭の件数と ⌃⌥A は答え待ちだけを扱う                                                                                      |
| 大   | 触れる画面で、見出しのボタンの当たり先がずれる | `components/sidebar-group-section.tsx`     | 「＋」の中心が「作業ツリーを追加」に、その中心が「⋯」に当たる             | 計測: `elementFromPoint` で3つの見出しとも同じ。実際のタップは未実施                                                             |
| 大   | 許可と拒否が近く、位置が動く                   | `components/row-ask-face.tsx`              | 上の行が伸びると、押す直前に「許可」の位置が変わる                        | 計測: 間隔 6px・高さ 22px、行の高さは 44〜116px。位置が動いて押し間違えることは推定                                              |
| 大   | 最も太い字が仕事を表さない                     | `components/session-row/`                  | 部屋の名前は番号から決まる名前で、今の仕事は 9px の灰色にしか出ない       | 計測: 部屋の名前 12px・太さ 600、フェーズ名 9px                                                                                  |
| 中   | 同じ状態を1行で最大6回示す                     | `components/session-row/`                  | 「返事を待っています」が上書きし、どのフェーズで止まったかが消える        | コード: 状態の語がフェーズ名の代わりに入る。計測: 答え待ちは枠・図柄・語・吹き出し・進行・固定文                                 |
| 中   | 字の 88% が 11px 未満                          | 行のほぼ全部                               | 画数の多い漢字が読めない。幅 390px では 8.1px まで縮む                    | 計測: 表示中のテキスト 106 個中 93 個。小さい字は利用者が許可した例外（`docs/architecture/screen-design/principle-and-type.md`） |
| 中   | 1440×900 で8件中6件しか見えない                | 行と下端                                   | 7番の失敗が下端の上で切れ、8番はスクロールしないと見えない                | 計測: 見える高さ 745px に対し中身 901px。吹き出しが行の高さの 41%                                                                |
| 中   | 時間だけの行ができる                           | `components/session-row/`                  | フェーズ名が折り返すと、進行の段が 12px から 41px に伸びる                | 計測: 8件中2件                                                                                                                   |
| 中   | 乗せると状態が消える                           | `components/session-row/`                  | 見ようとした行の「答え待ち」が「⋯」に替わる                               | 計測: `opacity: 0`。フォーカスしたときも同じ                                                                                     |
| 中   | 押せる要素の多くが 24px 未満                   | 見出し・行の「⋯」・「続き」                | 隣を押しやすい                                                            | 計測: 38 個中 27 個。見出しの3つは 18px で間隔 1px                                                                               |
| 中   | 使えない受付が場所を取り続ける                 | `components/sidebar-foot.tsx` と受付の部品 | 使えない旨の説明が 76px を占め、行より大きい字で出る                      | 計測: 下端の合計 115px（1440×900 の 13%）                                                                                        |
| 中   | 失敗の行に次の操作が無い                       | `components/session-row/`                  | 理由がセリフと同じ箱・同じ字で続き、何をすればよいか分からない            | コード: 出るのは理由の文だけ                                                                                                     |
| 中   | 待たせた時間が分からない                       | `components/session-row/`                  | 答え待ちの行も、依頼からの経過時間を出す                                  | 計測: 答え待ちの行に「経過 32秒」                                                                                                |
| 中   | 列の顔が仕事を名乗らない                       | `components/session-dock.tsx`              | 同じキャラクターが2件あると、番号でしか区別できない                       | コード: title は部屋の名前だけ                                                                                                   |
| 小   | 空の作業ツリーが名前を2回示す                  | `components/sidebar-group-section.tsx`     | 「kaze-note-4 セッションなし・kaze-note-4」と出て、作業中の行の間に挟まる | 計測: 2件で 48px                                                                                                                 |
| 小   | 下端の「設定」がサイドバーで最大の字           | `components/sidebar-foot.tsx`              | 使う頻度の低い入口が最も目立つ                                            | 計測: 14px。行の名前は 12px                                                                                                      |
| 小   | レーンの位置の数が右端からはみ出す             | `components/nested-lane-list.tsx`          | 右端がそろわない                                                          | 計測: 6px 外                                                                                                                     |
| 小   | 顔の無いキャラクターが空の円になる             | `components/session-row/`                  | 読み込みの失敗に見える                                                    | 計測: 8件中1件                                                                                                                   |
| 小   | 何もしていない行の状態が読み上げに無い         | `components/session-row/`                  | 読み上げでは、状態が無いのか分からないのかを区別できない                  | 計測: 行の読み上げ名に状態の語が無い                                                                                             |

字のコントラストは全部 4.5:1 以上で、改善点は無い（最小は選んだ行の時間の 4.52:1）。キーボードの順とフォーカスの輪も問題は無かった。

**残す点**: 会話を切り替えずに答えられること・番号と並びが動かないこと・状態を色だけでなく図柄と語でも示すこと。

## アプリごとの比較

VS Code の値は、公式リポジトリの確認時点の main のソースから読んだもので、製品の画面の実測ではない。「計算」は公開された値からの計算、「未確認」は読めなかったか記載が無かったもの。

### 行の密度と字

| アプリ        | 値                                                                                                                           | 出典         |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------ |
| VS Code       | 行は標準 54px（2段）・Inbox モード 44px・コンパクト 28px。見出し 26px。行の間 2px。題 13px、補助 11px、見出し 12px・太さ 600 | [V4][V5]     |
| shadcn/ui     | 行は既定 32px（14px の字）・小 28px（12px）・大 48px。幅 256px、図柄だけの列 48px                                            | [C1]         |
| GitHub Primer | 字 14px、1行の項目は 32px（計算）。見出し 12px・太さ 600。まとまりの間 8px                                                   | [P1][P2][P3] |
| Linear        | 数値は未確認。ラベルと図柄の位置をそろえ、密度を上げたことだけを公表                                                         | [L2]         |

Notion・ChatGPT・Claude・Slack・Vercel・Figma の値は未確認。

### まとまりの見出し

| アプリ        | 形と開閉                                             | 操作が見える時                           | 出典         |
| ------------- | ---------------------------------------------------- | ---------------------------------------- | ------------ |
| VS Code       | 図柄・名前・件数。乗せると図柄が開閉の三角に替わる   | 乗せたとき・フォーカス・メニューを開く間 | [V1][V3][V5] |
| Notion        | 見出しの名前を押すと畳む                             | 乗せたときに「•••」                      | [N1]         |
| Slack         | まとまりごとに絞り込みと並べ替えを設定               | 乗せたときに「⋯」と検索                  | [S2]         |
| Linear        | まとまりとチームを畳める                             | 未確認                                   | [L4]         |
| GitHub Primer | 親の項目は開閉だけを担う。区切り線はまとまりの間だけ | 見出しの右端に置ける。表示の条件は未確認 | [P2][P4]     |
| shadcn/ui     | 見出しと、右上の 20px の操作                         | 常に見える                               | [C1]         |
| v0            | チャットをプロジェクトごとに束ねる                   | 右クリック                               | [Z1]         |

VS Code には、畳んだ見出しに答え待ち・CI の失敗・未読の優先順で印を1つ出す設定がある（preview、既定オフ）[V4][V7]。

### 選んだ行と、対応が要る行

| アプリ        | 選んだ行                            | 対応が要る行                                                             | 並び順                                        | 出典             |
| ------------- | ----------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------- | ---------------- |
| VS Code       | 地の色                              | 答え待ちは図柄と 8% の地の色、失敗と未読は図柄。強い字の色もこの行に限る | 既定は作業場所ごと。緊急度の順は Inbox モード | [V1][V2][V5][V8] |
| GitHub Primer | 地の色・太さ 600・左に幅 4px の縦線 | 対象外                                                                   | 対象外                                        | [P2][P5]         |
| shadcn/ui     | 地の色・太さ 500                    | 対象外                                                                   | 対象外                                        | [C1]             |
| Slack         | 未確認                              | 未読は太字、自分宛ては数字。数字の赤は 2022 年に既定で弱めた             | 名前順・新しい順・優先度                      | [S2][S3][S4]     |
| Linear        | 未確認                              | 件数か点を選ぶ                                                           | Inbox を別の画面に分離                        | [L3][L5]         |
| v0            | 強調する（形は未確認）              | ファビコンに印                                                           | 最近の動きの順。のちに並びを安定させた        | [Z1]             |
| GitHub        | 未確認                              | 絞り込み（モバイル）                                                     | 新しい順・対応が要るものを先、などから選ぶ    | [G3]             |

### 行の操作と、多すぎる項目

| アプリ    | 行の操作                                                 | 多すぎる項目・終わった項目                     | 出典             |
| --------- | -------------------------------------------------------- | ---------------------------------------------- | ---------------- |
| VS Code   | 乗せたときとフォーカスで2つ。触れる画面では常に出し 44px | 1つのまとまりで5件を超えると「もっと見る」     | [V2][V4][V5][V6] |
| Claude    | 乗せたときに「⋮」                                        | 最近のチャットだけを出し「Show more」          | [A1][A2]         |
| Notion    | 乗せたときに「•••」                                      | まとまりごとに表示数を選び、超えた分は「More」 | [N1]             |
| Slack     | 未確認                                                   | 30 日動きの無い会話を隠す                      | [S1]             |
| ChatGPT   | 未確認                                                   | 終わったチャットをアーカイブへ移す             | [O1]             |
| shadcn/ui | 乗せたとき・フォーカス。768px 未満では常に出す           | 対象外                                         | [C1]             |

### 下端

| アプリ  | 下端に置くもの                   | 出典     |
| ------- | -------------------------------- | -------- |
| Claude  | アカウントと検索                 | [A1]     |
| Notion  | ワークスペース名。ゴミ箱・ヘルプ | [N1][N2] |
| Figma   | 通知と警告を、該当があるときだけ | [F1]     |
| VS Code | 未確認                           | 未確認   |

読んだ範囲では、文章の入力欄をサイドバーに常設する例は見つからなかった（検索欄を除く）。無いことの確認ではない。VS Code は書きかけの依頼をサイドバーに行として並べ、書く場所は中央の画面に置く（既定オフ）[V3]。

## tsukumo に当てはまる点

- **2段目の中身を状態で替える**（VS Code [V4]）。作業中はフェーズ名、答え待ちは問い、完了は締めの一言だけを出せば、段を減らせる
- **高さを伸ばすのは対応が要る行だけにする**（VS Code [V4]）。平常の行がそろい、伸びた行が目に入る
- **強い字と地の色を、答え待ち・未読・選択に限る**（VS Code [V5]）
- **見出しの操作は乗せたときに出し、最も使う1つだけ常に出す**（VS Code [V5]・Notion [N1]）。触れる画面では全部を常に出す
- **該当があるときだけ下端に出す**（Figma [F1]）。受付の 0 件と、新しい版の案内に使える
- **依頼の入力欄を常設せず、入口と件数だけを置く**（VS Code の Drafts [V3]）。受付の欄に使える

## tsukumo に当てはまらない点

- **緊急度の順への自動の並べ替え。** 行を状態で動かさないと決めている。VS Code も既定では使わず、v0 は並びの安定をあとから修正した
- **題を「…」で切る。** 狭い幅でも字を省かず折り返すと、利用者が決めている
- **28〜32px の1行の項目。** 移動のためのリンクの寸法で、顔とセリフが収まらない。見出し・受付の入口・設定には使える
- **長く動かない項目の自動の非表示。** tsukumo の行は動作中のセッションで、履歴ではない
- **項目を利用者が編集する機能。** 項目の種類が少なく、設定が増える欠点のほうが大きい

## 出典

確認日は全部 2026-12-29。VS Code のソースは確認時のコミットに固定した。`<vsc>` は `https://github.com/microsoft/vscode/blob/ad79150669ec7bdb26575cddb46783b9c3595d87/src/vs/workbench/contrib/sessions`。

- [V1] https://code.visualstudio.com/docs/agents/run/sessions/organize-sessions
- [V2] https://code.visualstudio.com/docs/agents/run/sessions/manage-sessions
- [V3] https://code.visualstudio.com/docs/agents/run/agents-window
- [V4] `<vsc>/browser/views/sessionsListRenderers.ts`
- [V5] `<vsc>/browser/media/sessionsList.css`
- [V6] `<vsc>/browser/views/sessionsList.ts`
- [V7] `<vsc>/browser/sessionsConfiguration.ts`（`showUnreadInCollapsedSections`）
- [V8] `<vsc>/browser/sessionsListModelService.ts`（`getStatusIcon`）
- [L2] https://linear.app/now/how-we-redesigned-the-linear-ui
- [L3] https://linear.app/changelog/2024-12-18-personalized-sidebar
- [L4] https://linear.app/changelog/2019-11-11-new-sidebar
- [L5] https://linear.app/docs/inbox
- [G3] https://github.blog/changelog/2026-07-08-github-mobile-improved-filters-and-sorting-for-copilot-sessions
- [P1] https://unpkg.com/@primer/primitives@11.10.1/dist/css/functional/size/size.css
- [P2] https://github.com/primer/react/blob/4dca8fd23d53c4b5686ac9302d999750942f2590/packages/react/src/ActionList/ActionList.module.css
- [P3] 同じコミットの `packages/react/src/ActionList/Group.module.css`
- [P4] https://github.com/primer/design/blob/main/content/components/nav-list.mdx
- [P5] 同じコミットの `packages/postcss-preset-primer/src/mixins/activeIndicatorLine.css`
- [N1] https://www.notion.com/help/navigate-with-the-sidebar
- [N2] https://www.notion.com/help/customize-your-sidebar
- [A1] https://support.claude.com/en/articles/18694317-get-started-with-the-new-look-in-claude
- [A2] https://support.claude.com/en/articles/8230524-delete-or-rename-a-conversation
- [O1] https://learn.chatgpt.com/docs/projects
- [S1] https://slack.com/help/articles/212596808-Adjust-your-sidebar-preferences
- [S2] https://slack.com/help/articles/360043207674-Organize-your-sidebar-with-custom-sections
- [S3] https://slack.com/help/articles/360025446073-Guide-to-Slack-notifications
- [S4] https://slack.com/blog/news/simpler-streamlined-sidebar
- [Z1] https://v0.app/changelog
- [F1] https://help.figma.com/hc/en-us/articles/360039831974
- [C1] https://github.com/shadcn-ui/ui/blob/00d00f6a6c64c5854dcfa5be1351d9f00c57383c/apps/v4/registry/new-york-v4/ui/sidebar.tsx
