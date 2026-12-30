// 採用後の ADR が、書き換えた正典の句を引いたまま残っている参照を、参照元のファイル・行・参照先・句で凍結した例外リスト。
// 行を足して通すのは、採用後の ADR が凍結で直せない句だけ。迷子でなくなった行は消す。
// 例外リスト自身が参照として拾われないよう、参照先のパスと句は別の値で持つ。

const TEST_TARGET = ["docs", "coding-standards", "test.md"].join("/")
const NOTICE_TARGET = ["docs", "architecture", "screen-design", "notice-and-failure.md"].join("/")
const BLOCK_FIELD_TARGET = ["docs", "architecture", "display", "block-field.md"].join("/")

const ISOLATE_TITLE = "単体の `node` project はファイルごとの隔離を外して走る"

export const FROZEN_STRAY_REFERENCES = [
  {
    source: "docs/architecture/adr/0056-report-progress-contract.md",
    line: 262,
    target: NOTICE_TARGET,
    phrase: "知らせの行",
  },
  {
    source: "docs/architecture/adr/0158-node-project-one-worker-batch.md",
    line: 130,
    target: TEST_TARGET,
    phrase: `${ISOLATE_TITLE}（\`isolate: false\`）`,
  },
  {
    source: "docs/architecture/adr/0173-dom-project-one-worker-batch.md",
    line: 9,
    target: TEST_TARGET,
    phrase:
      "`dom` project は、ストアや document の持ち越しで順によって落ちるファイルがあるので隔離したまま走らせる",
  },
  {
    source: "docs/architecture/adr/0173-dom-project-one-worker-batch.md",
    line: 135,
    target: TEST_TARGET,
    phrase: `${ISOLATE_TITLE}（\`isolate: false\`）`,
  },
  {
    source: "docs/architecture/adr/0173-dom-project-one-worker-batch.md",
    line: 141,
    target: TEST_TARGET,
    phrase: ISOLATE_TITLE,
  },
  {
    source: "docs/architecture/adr/0189-procedure-part.md",
    line: 7,
    target: BLOCK_FIELD_TARGET,
    phrase: ["実装待ちの形", "（ADR 0189）"].join(""),
  },
] as const satisfies readonly {
  readonly source: string
  readonly line: number
  readonly target: string
  readonly phrase: string
}[]
