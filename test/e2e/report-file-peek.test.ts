import { mkdir, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"

import type { Locator } from "playwright-core"

import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { git, initGitRepository } from "../fixture/git-repository.ts"
import { expect, test } from "./room-fixture.ts"
import type { ScenarioRoom } from "./scenario-open.ts"

export const WATCHED_REGIONS = ["main", "dispatch"] as const satisfies readonly E2eRegion[]

// 流れ: レポートの押せるパスに重ねる → ファイルの中身の浮き
// 場面: `report-file-peek`（行番号つきのパスに重ねると、指した行が浮きの見える範囲に送られていて、
//   浮きの上へポインタを動かしてホイールで送っても閉じない。390x844 で折り返したパスの上に出た浮きは、パスのどの行も覆わず、
//   重ねた1行目の点はパスが受け、浮きの頭の行の点は浮きが受ける）
// 残す理由: 実寸（行の箱の高さと送り位置・パスから浮きへ渡るポインタの移動・ホイールのスクロール・折り返したパスの行の箱と浮きの置き場所・
//   浮きとナビの帯の重なりの順）。中身と閉じる規則は `repository-link` の単体が持つ

test.describe("report → 押せるパスの浮き", () => {
  test("行番号つきのパスに重ねると、指した行が浮きの見える範囲にあり、浮きの上へ動かしてホイールで送っても閉じない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "report-file-peek",
      scene: "report-file-peek",
      viewport: "wide",
      domRoots: [],
    })
    await room.waitForEvent("turn-finished")
    // 場面の最初のパスは 29 行目を指す。
    const link = (await trackPeekedFile(room)).first()

    // 浮きはパスの最後の行の箱に接して出るので、その箱の中央から重ねて、真下へ動かす。
    const at = await link.evaluate((element) => {
      const rect = [...element.getClientRects()].at(-1) ?? element.getBoundingClientRect()
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    })
    const peek = room.page.getByRole("tooltip")
    await room.revealAfterResponse(peek, {
      response: "fileExcerpt",
      baseline: {
        kind: "after-act",
        act: async () => {
          await room.page.mouse.move(at.x, at.y)
          await room.page.clock.runFor(600)
        },
      },
    })

    const code = peek.locator("pre")
    const opened = await code.evaluate((element) => {
      const box = element.getBoundingClientRect()
      const row = element.querySelector('[data-pointed="true"]')?.getBoundingClientRect()
      return {
        scrollTop: element.scrollTop,
        pointedInView: row !== undefined && row.top >= box.top && row.bottom <= box.bottom,
      }
    })
    expect(opened.pointedInView).toBe(true)
    expect(opened.scrollTop).toBeGreaterThan(0)

    const box = await code.boundingBox()
    if (box === null) {
      throw new Error("浮きの行の箱が見えない")
    }
    await room.page.mouse.move(at.x, box.y + box.height / 2, { steps: 8 })
    await room.page.mouse.wheel(0, 120)
    await expect
      .poll(() => code.evaluate((element) => element.scrollTop))
      .toBeGreaterThan(opened.scrollTop)
    await expect(peek).toBeVisible()
  })

  test("折り返したパスの上に出た浮きは、パスのどの行も覆わず、重ねた1行目がそのまま押せて、頭の行がナビの帯に隠れない", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "report-file-peek-above",
      scene: "report-file-peek",
      viewport: "phone",
      domRoots: [],
    })
    await room.waitForEvent("turn-finished")
    // 場面の最初のパスは、狭い幅で2行に折り返し、下には浮きが収まらず、上に出した浮きの頭がナビの帯の高さに届く位置にある。
    const link = (await trackPeekedFile(room)).first()

    const lines = await link.evaluate((element) =>
      [...element.getClientRects()].map((rect) => ({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        top: rect.top,
      })),
    )
    const [firstLine] = lines
    if (firstLine === undefined || lines.length < 2) {
      throw new Error("パスが折り返していない")
    }
    const peek = room.page.getByRole("tooltip")
    await room.revealAfterResponse(peek, {
      response: "fileExcerpt",
      baseline: {
        kind: "after-act",
        act: async () => {
          await room.page.mouse.move(firstLine.x, firstLine.y)
          await room.page.clock.runFor(600)
        },
      },
    })

    // 下に出た浮きはここで落ちる（上に出ていることの確認を兼ねる）。差は座標の丸めの分だけ許す。
    const peekBottom = await peek.evaluate((element) => element.getBoundingClientRect().bottom)
    expect(peekBottom - firstLine.top).toBeLessThan(1)
    // 押下を外へ出さないよう、押さずに、ポインタの下の点を受ける要素で確かめる。
    const hitsPath = await link.evaluate(
      (element, point) => element.contains(document.elementFromPoint(point.x, point.y)),
      firstLine,
    )
    expect(hitsPath).toBe(true)
    const headHit = await peek.evaluate((element) => {
      const head = document.getElementById(`${element.id}-head`)
      if (head === null) {
        return "頭の行が無い"
      }
      const rect = head.getBoundingClientRect()
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
      return element.contains(hit) ? "浮き" : `浮きの外（${hit?.tagName ?? "無し"}）`
    })
    expect(headHit).toBe("浮き")
  })
})

/**
 * `report-file-peek` の場面の最初の2つのパスが指すファイルを、浮きの見える高さを超える行数の架空の中身で管理下に置き、
 * 本文の押せるパスが出るまで待つ。返すのは、本文の押せるパスの並び。
 */
async function trackPeekedFile(room: ScenarioRoom): Promise<Locator> {
  const path = "src/server/repository/adapter/repository-file.ts"
  await initGitRepository(room.cwd)
  await mkdir(join(room.cwd, dirname(path)), { recursive: true })
  await writeFile(
    join(room.cwd, path),
    Array.from({ length: 60 }, (_, index) => `// 架空の行 ${String(index + 1)}\n`).join(""),
  )
  await git(room.cwd, "add", path)
  await git(room.cwd, "commit", "--quiet", "-m", "架空のファイル")
  const links = room.page.locator('[data-region="main"] span[role="button"]')
  await room.revealAfterResponse(links.first(), {
    response: "listFiles",
    baseline: {
      kind: "after-act",
      act: () => room.page.reload({ waitUntil: "domcontentloaded" }).then(() => undefined),
    },
  })
  return links
}
