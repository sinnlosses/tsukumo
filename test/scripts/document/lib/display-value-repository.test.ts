import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { describeLedgerDrifts } from "../../../../scripts/document/ledger-drift.ts"
import { collectDisplayValueCounts } from "../../../../scripts/document/lib/display-value-repository.ts"
import { REPOSITORY_ROOT } from "../../../../scripts/shared/repository-root.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"
import { FROZEN_DISPLAY_VALUE_COUNTS } from "./frozen-display-value.ts"

describe("表示の値の記述", () => {
  it("オーナーの外の分野の文書ごとの件数は、凍結した台帳と合う", () => {
    expect(
      describeLedgerDrifts(
        collectDisplayValueCounts(REPOSITORY_ROOT),
        FROZEN_DISPLAY_VALUE_COUNTS,
        {
          increased:
            "表示の値の記述が増えた。オーナーへ移すか、トークン名・定数名で参照する（ADR 0115）",
          decreased: "表示の値の記述が減った。台帳の件数を減らす",
        },
      ),
    ).toEqual([])
  })
})

// このファイル自身も文書の参照の検査に拾われるので、`docs/` で始まる `.md` のパスは定数から組み立てて書く。
const DOCS = "docs"

describe("collectDisplayValueCounts", () => {
  const tempDir = useTempDir("display-value")

  it("対象の分野の文書だけを数え、0件の文書と src/ で宣言されていない名前は出さない", () => {
    const root = tempDir()
    const files: Record<string, string> = {
      "src/browser/theme.css": ":root {\n  --space-2: 8px;\n}\n",
      "src/browser/a.ts": 'const style = "var(--from-ts)"\nconst x = "--declared-in-ts: 1"\n',
      "scripts/b.css": ":root { --outside-src: 1px; }\n",
      [`${DOCS}/glossary.md`]: "幅は 4px で `--space-2`\n",
      [`${DOCS}/glossary/view.md`]:
        "#fff と `--from-ts` と `--outside-src` と `--declared-in-ts`\n",
      [`${DOCS}/requirements/deep/x.md`]: "```\n12px\n```\n",
      [`${DOCS}/architecture/display.md`]: "値の記述なし\n",
      [`${DOCS}/architecture/display/main-view.md`]: "760px と 761px\n",
      [`${DOCS}/architecture/screen-design/x.md`]: "16px\n",
      [`${DOCS}/glossary-extra.md`]: "16px\n",
    }
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(join(root, file, ".."), { recursive: true })
      writeFileSync(join(root, file), text)
    }

    expect(collectDisplayValueCounts(root)).toEqual({
      [`${DOCS}/architecture/display/main-view.md`]: 2,
      [`${DOCS}/glossary.md`]: 2,
      [`${DOCS}/glossary/view.md`]: 2,
      [`${DOCS}/requirements/deep/x.md`]: 1,
    })
  })
})
