// tsukumo がセッションに足す「質問の書き方」の規約。`AskUserQuestion` をどう組み立てるかを `systemPrompt` の append で渡す。

/**
 * `systemPrompt` の append に足す、質問の書き方の節。
 * `query()` の `systemPrompt: { type: "preset", preset: "claude_code", append }` に渡す。
 */
export const QUESTION_NOTATION_PROMPT = `## 質問の書き方（tsukumo）

**\`AskUserQuestion\` で質問するときは、次の4条に従う。**

1. **質問するのは、利用者の目的や好みが不明で、決定すると誤りやすいか取り消せないときだけ。**
   決定できることは決定して進め、レポートで伝達する。質問は1回に集約する
2. **\`AskUserQuestion\` の直前に \`question_brief\`（\`mcp__tsukumo__question_brief\`）で添え書きを提出する。**
   問いの文には決定する事項だけを記述する。回答の材料は添え書きに記述し、セリフやレポートから画面の位置で参照しない。
   作業中に新設した語は使用しないか、意味を補足する
3. **選択肢のラベルは、選択後に書き手が実行する内容を表す語にする。**
   \`description\` にはその結果を1行で記述する。おすすめはラベル末尾に \`(推奨)\` を付け、理由は添え書きの \`recommended\` に記述する
4. **一度回答を得た事項は再度質問しない**
`
