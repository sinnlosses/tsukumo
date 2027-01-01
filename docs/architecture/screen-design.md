# 画面のデザイン

ステータス: **正典**。

責務: 見た目（色・書体・レイアウトの計画とトークン、誰が差せるか、雑談モードの画面、背景、
画面のナビの帯、成果の画面）と、見た目の決定の書き方を持つ。層・共有層・部品・キャラクターパックは
`docs/architecture.md`。
読む時: 見た目に触るとき、見た目の決定を書くとき。
直す時: 見た目の決まりか、見た目の決定の書き方を変えたとき。

## このドキュメントの読み方

### このファイルは目次

節の本文は子のファイル（`docs/architecture/screen-design/`）にある。下の目次で子を1つ特定し、その子のファイルを丸ごと読む。

**節の番号は設計書の13章だったときのまま**（`13.1`〜`13.9`。`13.10` からは移したあとに続きの番号で足した）。コード・テスト・
`docs/history/` から素の「13.x」で指している箇所が多く、番号を識別子として保つため詰めない。

13.12 タスクのモーダルは `docs/architecture/display/task-modal.md` にある（この目次の子には無い）。

## 見た目の決定の書き方

見た目と画面の操作の決定は ADR にせず、今の形を持つ節に書く（ADR にするもの・しないものの線は `docs/architecture/adr.md`）。

**置き場。** 見た目（色・字の大きさ・余白・配置）は `docs/architecture/screen-design/` の子、表示物の振る舞い（何を出すか・開閉・キー）は
`docs/architecture/display/` の子。今の形を要件の文書（`docs/requirements/`）が既に持つなら、その節に書く。今の形を書く節が無い画面は、子を1つ足す。

**節に書くのは3つ。**

1. **今の形**: 値・当て先・場面。最新の1つだけを書く。
2. **見本**: `docs/history/mockup/<主題>-<日付>/compare.html` の案の名と、決めた人（「利用者が選択」か「書き手が決定」）。見本が無ければ省く。
3. **`採らなかった案` の箇条書き**: 案の名と、理由の1文。無ければ省く。

**変えるときは上書きする。** 今の形と見本を新しいものに置き換え、前の案は理由を添えて「採らなかった案」へ移し、前提が消えた案は削除する。
番号・ステータス・日付は付けない（変更の経過は、日付つきの見本と git の履歴から読む）。比較の全文と計測値は、見本のディレクトリに置く。
既存の ADR の記述を覆したら、その ADR のステータスの行き先にこの節を持つファイルのパスを書く（ステータスの規則は `docs/architecture/adr.md`）。

記入例（表の行の開き方）:

```md
`detail` のある行は、行のどこを押しても開け閉めし、触れているあいだと開いているあいだは行の地が1段上がる。
見本は `docs/history/mockup/table-row-detail-2026-12-19/compare.html` の案A「行ごと押せる行にする」（利用者が選択）。

**採らなかった案**:

- **案B 中身の書き出しを1行見せる。** 閉じた表が高くなり、押す所のある行と無い行が混ざる
- **案C 末尾に「詳細」の列を足す。** 表の横幅が広がり、行ごとに同じ字のボタンが並ぶ
- **案D 畳まずに常に出す。** 行の多い表が縦に長くなる
```

## 目次

この表は `pnpm run format` が子のファイルの責務の行から書き直すので、手で直さない。

| ファイル                                                                     | 説明                                                                                                                                                                                       |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `docs/architecture/screen-design/background.md`                              | 枠を持たない領域にだけ敷く背景画像。                                                                                                                                                       |
| `docs/architecture/screen-design/character-accent-and-create.md`             | 画面の差し色を編集する手続きの形、作るダイアログ、採らなかった案の在りか、色の検証とサイドバーの中身（13.6 設定の配置先の後半）。                                                          |
| `docs/architecture/screen-design/character-screen.md`                        | キャラクター画面と会話の画面の入れ替わり、キャラクター画面の中身（一覧・名乗り・表情・差し色・ミニ立ち絵・背景・消す帯）（13.6 設定の配置先の中ほど）。                                    |
| `docs/architecture/screen-design/chat-mode-history.md`                       | 13.7 雑談モードの画面のうち、返事を待つ間の「...」、会話を遡る、モードの操作子の配置先。                                                                                                   |
| `docs/architecture/screen-design/chat-mode-screen.md`                        | 13.7 雑談モードの画面の本文。                                                                                                                                                              |
| `docs/architecture/screen-design/chat-mode-sidebar-and-speech.md`            | 13.7 雑談モードの画面のうち、雑談のときのサイドバー、セリフを全文で出して吹き出しを2秒空ける決まり、時刻と日の区切り。                                                                     |
| `docs/architecture/screen-design/color.md`                                   | 13.2 Color。                                                                                                                                                                               |
| `docs/architecture/screen-design/command-palette.md`                         | コマンドパレット（⌘K）と、画面全体で効くショートカットの割り当て・効く条件・キーの字の見せ方。                                                                                             |
| `docs/architecture/screen-design/conversation-phase.md`                      | 会話の画面のメインビューの中身を局面で入れ替える約束、局面の判定、遷移、カードを移るキーと送るキー、補足メッセージの欄。                                                                   |
| `docs/architecture/screen-design/design-token.md`                            | 余白・角丸・影・動きのデザイントークンの段と値、使い分け、直書きの許す範囲、`ui/` の箱の部品（`Surface`・`Badge`・`StatusIcon`・`Divider`）、見本帳（`#design`）の配置先、開閉の印を持つ。 |
| `docs/architecture/screen-design/diary-spread.md`                            | 成果の画面の振り返りのボタンの扱い、書き終わりの知らせ、日記帳の見開き、見本、仮に決めたこと。                                                                                             |
| `docs/architecture/screen-design/diary.md`                                   | 成果の画面（つくもの日記帳）の並び、日記の区画、しおり、小さな驚き、色、灯りの暦、空の日の見え方。                                                                                         |
| `docs/architecture/screen-design/inquiry.md`                                 | 許可要求と質問のカード（お伺い）、迎える局面の始め方の一覧、おすすめのカードの中身の作り方。                                                                                               |
| `docs/architecture/screen-design/layout.md`                                  | 領域の並び・揃え・図の高さ・欄外注の列・やり取りの列・中くらいのビューポート幅と、パック・使う人が差すものの受け渡し。                                                                     |
| `docs/architecture/screen-design/left-column.md`                             | 会話の画面の左の列に置くセッションの題・やり取りの並び・過去のセッションと、選んだ過去のセッションを中央の列で読む形。                                                                     |
| `docs/architecture/screen-design/narrow-screen-ask-card-and-input.md`        | 760px 以下のビューポートの入力欄と、そのすぐ上に出る答え待ちのカードの形・寸法・振る舞いを持つ。                                                                                           |
| `docs/architecture/screen-design/narrow-screen-overflow.md`                  | 画面の門を足して、狭い画面の頭の1段目（760px 以下）か画面のナビの帯（761〜800px）に収まらなくなったときの決め方を持つ。                                                                    |
| `docs/architecture/screen-design/narrow-screen-stage-drawer-and-keyboard.md` | 760px 以下のビューポートで入力欄の上に出る顔と吹き出し、頭の ≡ から右に出る引き出し、ソフトウェアキーボードが出たときの畳み方を持つ。                                                      |
| `docs/architecture/screen-design/narrow-screen.md`                           | 760px 以下のビューポートの縦1列の配置、色と書体の宛て先、部品の行き先、頭の形、本文・板、押せる大きさ、見本に無い場面。                                                                    |
| `docs/architecture/screen-design/nav-current-work.md`                        | 状態の語と印の決め方、答え待ちの「お伺いへ」（帯のいまの作業の前半）。                                                                                                                     |
| `docs/architecture/screen-design/nav-gear-and-face.md`                       | 設定の歯車（設定のダイアログの5つの面）、帯の顔、キャラクターの選択メニュー。                                                                                                              |
| `docs/architecture/screen-design/nav-mode-control.md`                        | 帯から変える動き方の操作子。                                                                                                                                                               |
| `docs/architecture/screen-design/nav-room-and-switch.md`                     | 帯の部屋の名前、セッションのラベル、切り替え画面、会話の画面の帯とサイドバーの下端の帯。                                                                                                   |
| `docs/architecture/screen-design/nav-strip.md`                               | 13.9 画面のナビゲーションの本文。                                                                                                                                                          |
| `docs/architecture/screen-design/nav-usage.md`                               | サイドバーの使用量の行、プラン使用量のカード、帯ができて外したもの、帯が奪う面積の実測。                                                                                                   |
| `docs/architecture/screen-design/nav-work-plan-and-background-task.md`       | 帯のいまの作業の後半（ワークプラン・依頼の手順の範囲・前の依頼の失敗）と、バックグラウンドタスク。                                                                                         |
| `docs/architecture/screen-design/notice-and-failure.md`                      | 会話の画面の離れていたあいだの線、タブの題の印、読み上げとフォーカス、進行の計測値の記録、失敗の表示。                                                                                     |
| `docs/architecture/screen-design/principle-and-type.md`                      | 画面のデザインの前置き、6つの原則、書体・文字の段・行間と幅。                                                                                                                              |
| `docs/architecture/screen-design/report-head.md`                             | レポートの頭の合図の行（検証結果・フェーズごとの時間）、ファイルの部品、レポートの部品のあき。                                                                                             |
| `docs/architecture/screen-design/report-review.md`                           | 保存した最終レポートを開き直して読むページ（配置・情報の置き場・一覧と絞り込み・紙・舞台・聞く・消す・狭い幅）。                                                                           |
| `docs/architecture/screen-design/scene-behavior.md`                          | 場面ごとのキャラビューの吹き出し・表情・動きの早見表と、13.13 の採らなかった案。                                                                                                           |
| `docs/architecture/screen-design/session-sidebar-worktree.md`                | セッションのサイドバーでプロジェクト・セッション・作業ツリーを加える入口と、作業ツリーを追加・削除するダイアログ。                                                                         |
| `docs/architecture/screen-design/session-sidebar.md`                         | 本体のページの左に置くセッションのサイドバーの置き方と段、情報の置き場、頭と群と行、行の中の答え、選択とフォーカス、キー、幅、閉じる操作、サーバを終える操作。                             |
| `docs/architecture/screen-design/setting-place.md`                           | 帯・サイドバー・歯車・キャラクター画面への割り振り、新しいセッションの既定、話しかける間合い、演出の速さ、キャラクターの切り替えの覚え方（13.6 設定の配置先の前半）。                      |
| `docs/architecture/screen-design/stage-and-paper-yardstick.md`               | 「舞台と紙」（案A）に作り直す画面の6場面（迎える・頼む・待つ・答える・読む・戻る）ごとの合格の画・数の物差しと目標・手本の製品と、作り直す前の画面の値。                                   |
| `docs/architecture/screen-design/task-intake.md`                             | サイドバーの受付の欄（配置・作業先の選択・処理中と失敗の行・狭い幅）と、受付から来たドラフトの印・受け取った時刻・依頼の文の表示位置。                                                     |
| `docs/architecture/screen-design/token-usage-review.md`                      | トークン消費の画面の「減らし方を見てもらう」区画の文言・配置・押せない条件・経過時間の書式と、結果の場面。                                                                                 |
| `docs/architecture/screen-design/work-strip.md`                              | 会話の画面のメインビューのカードの頭に固定する進み具合のプログレスバー（状態の印と見出し・下線の区間と位置・手順のボタンと開く一覧）と、下段に出すいまの手順の一文。                       |
