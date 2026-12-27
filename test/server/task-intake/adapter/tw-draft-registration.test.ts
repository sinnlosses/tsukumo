import { chmod, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { registerTaskDraft } from "../../../../src/server/task-intake/adapter/tw-draft-registration.ts"
import type {
  IntakeDraft,
  IntakeJob,
} from "../../../../src/server/task-intake/core/task-intake-queue.ts"
import { checkedSessionSlot } from "../../../fixture/session-slot.ts"
import { checkedTaskIntakeRequestId } from "../../../fixture/task-intake.ts"

const REQUEST = '架空の依頼の文 "$HOME"\n2行目'
const DRAFT: IntakeDraft = {
  title: "架空の題",
  purpose: "架空の目的",
  difficulty: "opus",
  loopable: "N",
  reaction: { text: "架空の一言", expression: "default" },
}

describe("registerTaskDraft", () => {
  let dir: string

  beforeEach(async () => {
    dir = await realpath(await mkdtemp(join(tmpdir(), "tsukumo-intake-tw-")))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  /** 引数（NUL 区切り）・cwd・stdin を書き残してから `rest` を実行する偽の `tw`。 */
  async function fakeTw(...rest: readonly string[]): Promise<string> {
    const script = join(dir, "tw")
    await writeFile(
      script,
      [
        "#!/bin/sh",
        `pwd >> "${dir}/cwd"`,
        `printf '%s\\0' "$@" >> "${dir}/args"`,
        `cat > "${dir}/stdin"`,
        ...rest,
        "",
      ].join("\n"),
    )
    await chmod(script, 0o755)
    return script
  }

  function job(workRepo?: string): IntakeJob {
    return {
      id: checkedTaskIntakeRequestId("架空-1"),
      text: REQUEST,
      workplace: {
        home: dir,
        homeName: "架空",
        ...(workRepo === undefined ? {} : { workRepo }),
      },
      voiceSlot: checkedSessionSlot(1),
      sameWorkplace: true,
      receivedAt: 0,
    }
  }

  const written = (name: string) => readFile(join(dir, name), "utf8")

  it("作業先の home で new --draft を1回打ち、依頼の文は --intake-request だけに渡す", async () => {
    const result = await registerTaskDraft(await fakeTw(), job(), DRAFT)

    expect(result).toEqual({ kind: "registered" })
    expect(await written("cwd")).toBe(`${dir}\n`)
    expect((await written("args")).split("\0").slice(0, -1)).toEqual([
      "new",
      "--draft",
      "--summary",
      "架空の題",
      "--difficulty",
      "opus",
      "--loopable",
      "N",
      `--intake-request=${REQUEST}`,
      "--body-file",
      "-",
    ])
    expect(await written("stdin")).toBe("## 目的・背景\n\n架空の目的\n")
  })

  it("別リポジトリ宛ては本文に作業先の節を足す", async () => {
    await registerTaskDraft(await fakeTw(), job("架空の別リポジトリ"), DRAFT)

    expect(await written("stdin")).toBe(
      "## 目的・背景\n\n架空の目的\n\n## やること\n\n### 作業先\n\n- `架空の別リポジトリ`\n",
    )
  })

  it("終了コードが 0 でなければ refused", async () => {
    const result = await registerTaskDraft(await fakeTw("exit 2"), job(), DRAFT)

    expect(result).toEqual({ kind: "failed", reason: "refused" })
  })

  it("時間内に終わらなければ timed-out", async () => {
    const result = await registerTaskDraft(await fakeTw("exec sleep 5"), job(), DRAFT, 500)

    expect(result).toEqual({ kind: "failed", reason: "timed-out" })
  })

  it("起こせなければ workflow-missing", async () => {
    const result = await registerTaskDraft(join(dir, "無い-tw"), job(), DRAFT)

    expect(result).toEqual({ kind: "failed", reason: "workflow-missing" })
  })
})
