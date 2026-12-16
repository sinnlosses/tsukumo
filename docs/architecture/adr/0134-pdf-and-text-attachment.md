# 入力欄に PDF とテキストのファイルも添え、文書は画像と別の配列で運び、記録には名前・種類・大きさだけを残す（2026-12-16）

ステータス: 一部置き換え（→ 0138）

覆された決定:

- 0138: 論点 7 の落とした分の知らせ（理由の区分を2つから6つにし、文言と並べ方を改める）

**入力欄に、画像に加えて PDF とテキストのファイルを添えられるようにする。受け付けるのは Claude の API が `image`・`document` ブロックで直接受け付ける形式だけで、PDF とテキストは拡張子や `File.type` ではなく中身で判定する。件数は画像と文書を合わせて1件の依頼に2件、1件の上限は画像と PDF が 5 MiB・テキストが 128 KiB。型は画像の配列 `images` をそのまま残し、文書を別の配列 `documents` で運ぶ。文書は格納先・原寸の経路・コピーを持たず、記録には名前・種類・大きさだけを載せ、雑談のアーカイブにも書かない。入力欄のボタンの印はクリップにし、文書は種類の印とファイル名の札で見せる。この ADR は要件の「2.2 対象外とすること」のファイルの貼り付けの項を覆し、画像の添付の要件を `docs/requirements/file-attachment.md` へ移して改める。**

## 何が困っていたか

- 入力欄に添えられるのは画像4種だけで、PDF・Markdown・CSV・ソースコードのように API が `document` ブロックで直接受け付けるファイルを、依頼と一緒に渡せない
- 要件はこれを意図して対象外にしていた。理由は「`@` のファイル補完がパスを渡す道を既に持っている」で、パスの無い穴はクリップボードの画像だけと見ていた
- パスの道が届かない場面が残る。プロジェクトの外にあるファイル（ダウンロードした PDF・Finder から落としたファイル）は `@` の補完に出ないので、利用者は先にプロジェクトへ写す手間を払う

## 利用者が決めたこと（2026-12-16）

次の項は蒸し返さない。

- 2.2 の「ファイルの貼り付け」の除外を覆し、画像以外のファイルも添付できるようにする
- 受け付ける範囲は、Claude の API が公式に受け付ける形式（SDK の型で `image`・`document` ブロックに載るもの）に限る。docx・xlsx のように API が直接受け付けない形式は、変換せず対象外にする
- 入力欄の画像のボタンの印は、クリップ（lucide の `Paperclip`）に替える
- tsukumo が新しく残す場所を作らない、という画像の添付の約束は保つ

## 前提の裏取り

| 前提                                                                  | 確かめた場所                                                                                                                       | 結果                                                                                                                                                                                         |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `document` ブロックは PDF を base64 で、テキストを文字列で受け付ける  | `@anthropic-ai/sdk` 1.17.0 の `resources/messages/messages.d.ts` の `DocumentBlockParam`・`Base64PDFSource`・`PlainTextSource`     | 一致。`Base64PDFSource` は `media_type: 'application/pdf'`・`type: 'base64'`、`PlainTextSource` は `media_type: 'text/plain'`・`type: 'text'`・`data: string`。どちらも `title` を付けられる |
| Agent SDK の user メッセージは `document` ブロックを運べる            | `@anthropic-ai/claude-agent-sdk` 0.3.337 の `sdk.d.ts` の `SDKUserMessage.message` の説明                                          | 一致。「content blocks (text, image, document, tool_result, ...)」。貼り付けの欄（`pasted_content`）は文字以外を捨て、画像と文書は `message.content` で送るよう書いてある                    |
| 駆動は内容ブロックの型を SDK のまま使うので、文書のブロックも型で通る | `src/server/session-driver/adapter/sdk/sdk-prompt-stream.ts` の `PromptContentBlock`                                               | 一致。`SDKUserMessage` の `content` の要素の型そのもの                                                                                                                                       |
| 今の画像は1件の依頼に2枚・1枚 5 MiB                                   | `src/shared/session-driver/prompt-image.ts` の `MAX_PROMPT_IMAGE_BYTES` と枚数の定数（いまは `MAX_PROMPT_ATTACHMENTS`）            | 一致                                                                                                                                                                                         |
| WebSocket の1フレームの上限は 16 MiB                                  | `src/server/view-server/adapter/rpc/session-socket.ts` の `MAX_MESSAGE_BYTES`                                                      | 一致                                                                                                                                                                                         |
| data URL の読み取りは形式を問わず、形式は呼び出し側の表が決める       | `src/shared/utils/image-data-url.ts` の `parseImageDataUrl`                                                                        | 一致。PDF の data URL もこのまま読める                                                                                                                                                       |
| 共通の欄の `refine` は、union の枝が `extend` しても効く              | zod 4.6.7 で `refine` を付けた object を `extend` した枝2本の `discriminatedUnion` に、合計3件の値を通した                         | 一致。合計の超過で落ち、2件は通る                                                                                                                                                            |
| 画像を名に含む型の参照の広がり                                        | `git grep -l PromptImage -- src`（HEAD 00e1eb0e5）                                                                                 | 43 ファイル                                                                                                                                                                                  |
| 依頼の `document` ブロックが claude の transcript に残る              | Agent SDK 0.3.337 を API の宛先を閉じたポート・設定ディレクトリを一時の場所にして起こし、架空の PDF とテキストを添えた依頼を流した | 一致。user の行に `document` ブロックが `source.type`（`base64`・`text`）と `title` つきで残り、`getSessionMessages` も同じ形で返す。API が応答したあとの行の書き換えは未確認                |

## 決めたこと

### 論点 1: 対象外の範囲

**採る: 2.2 の対象外を「API の `image`・`document` ブロックに載らない形式（docx・xlsx・zip など）の添付と、tsukumo が形式を変換して渡すこと」に絞る。**

- docx から文字を抜く・PDF を画像にする、のような変換をすると、変換の正しさと費用を tsukumo が持つ。API が直接受け付けない形式は `@` でパスを渡し、Claude Code の道具に任せる
- `document` ブロックの `source` のうち、使うのは中身をそのまま載せる `Base64PDFSource` と `PlainTextSource` の2つ。URL で指す PDF（`URLPDFSource`）・Files API の id（`FileDocumentSource`）・内容ブロックの文書（`ContentBlockSource`）は使わない。入力欄が受け取るのは利用者の手元のファイルで、外へ上げる経路を作らない

### 論点 2: 受け付ける形式と判定

**採る: 画像は今のまま `File.type` で判定し、PDF とテキストは中身で判定する。ファイルを選ぶウィンドウの絞り込み（`<input type="file">` の `accept`）は外す。**

| 種類     | ブラウザの判定                                                                                                                | サーバの検査                                                            | モデルへ渡す形                                                           |
| -------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 画像     | `File.type` が png・jpeg・gif・webp の4つ（変えない）                                                                         | 変えない                                                                | `image` ブロック（変えない）                                             |
| PDF      | 先頭が `%PDF-`。`File.type` と拡張子は見ない。data URL は `File.type` によらず `data:application/pdf;base64,` で組む          | data URL の media type が `application/pdf` で、base64 の頭が `JVBERi0` | `document` ブロック。`source` は `Base64PDFSource`、`title` はファイル名 |
| テキスト | 画像でも PDF でもなく、UTF-8 として厳密に読め（`TextDecoder` の `fatal: true`）、NUL を含まない。`File.type` と拡張子は見ない | NUL を含まず、UTF-8 のバイト数が上限以下                                | `document` ブロック。`source` は `PlainTextSource`、`title` はファイル名 |

- 中身で判定するのは、`.md`・`.ts`・`.json`・`.csv` の `File.type` がブラウザによって空かまちまちで、拡張子の表は終わりが無いため。docx・xlsx・zip は UTF-8 として読めずに落ちる
- 判定の順は画像 → PDF → テキストで、どれにも当たらないファイルは「読めない種類」として落とす。`.svg` は画像の4つに入らないが UTF-8 の文字なので、テキストとして渡る（絵としては渡らない）
- `JVBERi0` は `%PDF-` の base64 で、サーバはデコードせずに頭を見る
- `accept` を外すのは、選ぶウィンドウで絞ると、中身で判定する種類（拡張子の無いテキストなど）を選べないため。落としたときは入力欄の知らせの1行が出る
- 貼り付けで受け取るのはクリップボードのファイルだけ。文字列の貼り付けは今のまま欄に文字として入る
- 引用（`citations`）は付けない。モデルの答えの形を変えるので、添付とは別に決める

### 論点 3: 上限

**採る: 件数は画像と文書を合わせて1件の依頼に2件。1件の上限は画像 5 MiB（変えない）・PDF 5 MiB（デコード後）・テキスト 128 KiB（UTF-8 のバイト数）。`MAX_MESSAGE_BYTES` の 16 MiB は変えない。**

| 何          | 上限                        | わけ                                                                                                     |
| ----------- | --------------------------- | -------------------------------------------------------------------------------------------------------- |
| 件数        | 画像と文書を合わせて 2 件   | 1件の上限の最大（5 MiB）が画像と PDF で同じなので、合わせた件数を今の2枚に据えれば最悪値が今と変わらない |
| 画像1枚     | 5 MiB                       | 変えない                                                                                                 |
| PDF 1件     | 5 MiB（デコード後）         | 画像と同じ枠に収め、最悪値を今のままにする                                                               |
| テキスト1件 | 128 KiB（UTF-8 のバイト数） | 下の3つめの箇条                                                                                          |

- 1フレームの最悪値は今と同じ画像2枚で、base64 の原寸 ≒ 13.33 MiB ＋ コピー ≒ 0.67 MiB。PDF 2件はコピーが無いぶん小さく、テキストは JSON の escape で最大6倍になっても1件 0.75 MiB。どの組み合わせも 16 MiB の内側に収まる
- 1件の依頼ぶんの最悪値（≒ 13.33 MiB）は、API のリクエストの上限のうち最も狭い Bedrock の 20 MB の内側に収まる。前のターンの添付が履歴として同じリクエストに載る分は数えない（今の画像と同じ）
- テキストを 128 KiB に絞るのは、添付が transcript に残り、以後の毎ターンでコンテキストを占めるため。2件で 256 KiB は英文でおよそ 6.5 万トークン（推測。1トークンを 4 バイトとして割った）で、200k トークンの窓に会話の余地を残す。大きいファイルは `@` でパスを渡し、Claude Code の `Read` が要る所だけ読むほうが勝る
- 件数の定数は、画像の `MAX_PROMPT_IMAGES` を置き換える合わせた件数の1つにする。`prompt` コマンドの境界で `images` と `documents` の長さの和を1回確かめ、ブラウザの取り込みも同じ定数で落とす

### 論点 4: 型の形

**採る: 画像は `images`（`PromptImage`・`RecordedPromptImage`）のまま残し、文書を別の配列 `documents` で運ぶ。**

```ts
// src/shared/session-driver/ に置く prompt-attachment.ts
export const MAX_PROMPT_ATTACHMENTS = 2 // 画像と文書を合わせた件数。MAX_PROMPT_IMAGES を置き換えて消す

// src/shared/session-driver/ に置く prompt-document.ts
export type PromptDocument =
  | { readonly format: "pdf"; readonly name: string; readonly data: string } // data:application/pdf;base64,...
  | { readonly format: "text"; readonly name: string; readonly text: string }

export type RecordedPromptDocument = {
  readonly format: "pdf" | "text"
  readonly name: string
  readonly bytes: number // PDF はデコード後、テキストは UTF-8 のバイト数
}
```

- 契約: `src/shared/contract/session.ts` の `promptBase` に、`images` の隣へ `documents`（省いたら空）を足す。合わせた件数は `promptBase` の `refine` で確かめ、union の各枝は `extend` でそれを引き継ぐ（前提の裏取りの表）
- イベントと記録: 依頼（`request`）と横の問い（`aside`）のイベント、記録、メインビューの依頼の形、雑談のやり取りの利用者の行に、`images` の隣へ `documents: readonly RecordedPromptDocument[]` を足す
- 駆動: `sdk-prompt-stream.ts` に文書を内容ブロックにする関数を足す。PDF は `{ type: "document", source: { type: "base64", media_type: "application/pdf", data }, title: name }`、テキストは `{ type: "document", source: { type: "text", media_type: "text/plain", data: text }, title: name }`。`content` の並びは [画像…, 文書…, 文面] で、文書を問いの前に置く。駆動に渡す `Prompt` の `images` は画像と文書の両方のブロックを運ぶので、名を改める（例 `blocks`）
- 変えないもの: 格納先（`prompt-image-shelf.ts`）・原寸の経路・コピー・雑談の画像の保存。文書はどれも通らない

### 論点 5: 記録と復元

**採る: 文書はコピー・原寸・格納先の id を持たず、記録には名前・種類・大きさの3つだけを載せる。復元は transcript の依頼の `document` ブロックから同じ3つを作り直す。**

- 中身は claude の transcript にだけ残り、tsukumo はどこにも書かない
- 復元は、利用者の依頼の行の `document` ブロックから `RecordedPromptDocument` を作り、イベントの `documents` に直接入れる。格納先の id が要らないので、画像の原寸のような別の運び方は足さない
- 名前は `title`、無ければ種類の語（「PDF」「テキスト」）。大きさは PDF が base64 のデコード後、テキストが UTF-8 のバイト数

### 論点 6: 雑談のアーカイブ

**採る: 文書は中身もファイル名も件数も書かず、アーカイブの行の欄も足さない。**

- `docs/coding-standards/conversation-content.md`「会話内容の扱い」の例外の表の「雑談で貼った画像」の行は広げない
- ファイル名も利用者の会話の一部なので、名前だけを残すことも新しく残す場所に当たる。「tsukumo が新しく残す場所を作らない」の約束はそのまま保つ

### 論点 7: 画面での見え方

**採る: ボタンはクリップの印と「ファイルを添える」のラベルにする。文書は画像のカードと同じ高さの札で、種類の印・ファイル名・種類の語と大きさを見せる。押しても開かない。**

- ボタン: 印は lucide の `Paperclip`、ラベルは「ファイルを添える」。上限まで添えたときは「添付は2件まで（外すと添えられる）」。狭い画面のメニューの項も「ファイルを添える」。道具の行の案内は「ファイルは貼り付けかドロップでも」
- 送る前の札: 画像は今のカードのまま。文書は画像のカードと同じ高さのカードに、種類の印（lucide の `FileText`）・ファイル名（1行で、はみ出しは省く）・種類の語と大きさ（例「PDF・1.2 MB」）・外す `×` を並べる。並びは画像 → 文書。札の末尾の件数は「1 / 2 件」
- 送ったあと: 仕事は依頼の見出しの下、雑談は吹き出しの中で、画像のコピーの後ろに文書の札（`×` なし）を並べる。札は押しても開かない（文書の中身を画面へ配る経路を作らない）。復元のあとも同じ札が戻る
- 落とした分の知らせ: 理由の区分は今の2つ（件数の超過・読めない種類か大きすぎる）のまま、文言を「添付は2件まで」「読めない種類か大きすぎる」に改める。大きさの上限が種類で違うので、数を文言に入れない

### 論点 8: `@` との住み分け

**採る: `@` はパスを渡し、添付は中身を渡す。要件の文書に、どちらが向くかを表で書く。**

| 観点         | `@` のパス                                                         | 添付                                                                                                                      |
| ------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| 渡すもの     | パス。Claude Code が `Read` で要る所だけ読む                       | 中身。依頼と一緒にモデルへ渡る                                                                                            |
| 向くもの     | プロジェクトの中のファイル・大きいファイル・何度も読み直すファイル | パスの無いもの（クリップボード）・プロジェクトの外のもの（ダウンロードしたファイル・Finder から落としたもの）・小さいもの |
| コンテキスト | 読んだ分だけ                                                       | 添えた全体が transcript に残り、以後の毎ターンで占める                                                                    |
| 形式         | どんな種類でも（読めるかは Claude Code の道具による）              | API の `image`・`document` ブロックに載る形式だけ                                                                         |

## 調べないこと

- PDF のページ数（1件のリクエストに 600 ページ、コンテキストの窓が 1M トークン未満なら 100 ページ）。ブラウザに PDF の解析器が無く、数えるためだけに pdf.js を入れる重さが見合わない
- パスワード付き・暗号化された・壊れた PDF
- 添付が積み重なって、コンテキストの窓や API のリクエストの上限を超えること
- どれも API の誤りとしてターンに出る。Claude Code はメディアの誤りを知らせる文言と、失敗したメディアの種類を以後の送信で扱い分ける作りを持つ（下の出典の推測）

## 採らなかった案

| 案                                                                         | 物差し                                                                                                                                                                                                                                                                                                                                    | 判定     |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| 判別共用体1本の `PromptAttachment`（`kind` で画像・PDF・テキストを分ける） | 合わせた件数を配列の上限1つで表せ、添えた順が残る。代わりに、画像だけを扱う消費者（格納先・原寸の経路・コピーの作り直し・記録の id の解放・雑談のアーカイブ）がどこも `kind` で絞り直し、記録の画像が sent・restored の判別を包む入れ子になる。`images` から `attachments` への改名が 43 ファイルに及び、どれも画像の振る舞いは変わらない | 採らない |
| 拡張子か `File.type` の表で PDF とテキストを判定する                       | `.md`・`.ts`・`.json` の `File.type` は空かまちまちで、拡張子の表は終わりが無い                                                                                                                                                                                                                                                           | 採らない |
| 件数を画像と文書で別枠にする（画像2・文書2）                               | 最悪値が倍の ≒ 26.7 MiB になり、`MAX_MESSAGE_BYTES` の 16 MiB と Bedrock の 20 MB を超える                                                                                                                                                                                                                                                | 採らない |
| テキストの上限も 5 MiB にする                                              | 1件で 200k トークンの窓を超えうる。大きいファイルは `@` のほうが勝る                                                                                                                                                                                                                                                                      | 採らない |
| PDF のページ数をブラウザで数える（pdf.js を入れる）                        | 数えるためだけの依存が重い。超えたら API の誤りで分かる                                                                                                                                                                                                                                                                                   | 採らない |
| 雑談のアーカイブに文書の名前と件数を書く                                   | 新しく残すものが増え、会話内容の例外の表を広げる                                                                                                                                                                                                                                                                                          | 採らない |

失うのは、画像と文書が混ざった添えた順だけ。モデルへは [画像…, 文書…, 文面] で渡し、画面では画像のコピーの列と文書の札の列を分けて並べるので、混ざった順は要らない。合わせた件数は、案の利点だった上限1つの代わりに、契約の `refine` とブラウザの取り込みの2か所で守る。

## この ADR が改めるもの

| 文書                                                                                       | 扱い           | 改めたあとの形                                                                                                                  |
| ------------------------------------------------------------------------------------------ | -------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `docs/requirements/purpose-and-scope.md`「2.2 対象外とすること」の、ファイルの貼り付けの項 | 書き直し       | 対象外は、API の `image`・`document` ブロックに載らない形式と、tsukumo が変換して渡すことだけ                                   |
| 画像の添付の要件（4.10）                                                                   | 移して書き直し | `docs/requirements/file-attachment.md`「4.10 ファイルの添付」。形式・上限・見え方・会話内容の扱いを改め、`@` との住み分けを足す |
| `docs/requirements/session-restore.md` の、4.10 への参照                                   | 貼り替え       | 新しいファイル名                                                                                                                |
| 共有の契約・入力欄・狭い画面の文書の、添付の記述                                           | 実装で直す     | 実装の段が、コードと同じ変更で直す                                                                                              |

## 出典

- SDK の型: `@anthropic-ai/sdk` 1.17.0 の `resources/messages/messages.d.ts`（`DocumentBlockParam`・`Base64PDFSource`・`PlainTextSource`・`ContentBlockParam`）と、`@anthropic-ai/claude-agent-sdk` 0.3.337 の `sdk.d.ts`（`SDKUserMessage.message` と `pasted_content` の説明）
- PDF の上限: https://platform.claude.com/docs/en/build-with-claude/pdf-support の「Check PDF requirements」の表。Maximum request size は第一者 API で 128 MB（平台ごとに違う）、Maximum pages per request は 600（コンテキストの窓が 1M トークン未満なら 100）、形式はパスワード・暗号化の無い標準の PDF。同じページの注に、.txt・.csv・.md は `text/plain` で `document` ブロックに載り、.xlsx・.docx は載らないとある
- リクエストの上限: https://platform.claude.com/docs/en/api/overview の「Request size limits」。Messages は第一者 API で 128 MB。Bedrock は 20 MB、Google が運用する Google Cloud は 30 MB、Claude Platform on AWS・Anthropic が運用する Google Cloud・Microsoft Foundry は 32 MB
- テキストの文書をインラインで渡す形: https://platform.claude.com/docs/en/build-with-claude/citations の「Plain text documents」
- Claude Code 本体（`claude-agent-sdk-darwin-arm64` 0.3.337 のバイナリの文字列。推測扱い）: PDF の上限を「max 100 pages, 20 MB」で知らせる文言と、`request_too_large`・`document_block`・`image_block`・`media_budget` の誤りから失敗したメディアの種類を割り出し、以後の送信でその種類を含む user メッセージを扱い分ける作り

## 見直す条件

- 実装の段で、依頼の `document` ブロックが transcript に残らないと分かったら、論点 5 の復元（札を戻す）を外すか、別の形で戻すかを決め直す
- テキストの 128 KiB で足りないという声が続いたら、コンテキストに占める割合を測ってから上限を決め直す
- API がブラウザから扱える新しい形式を `document` ブロックに足したら、論点 2 の表に行を足すかを決める
