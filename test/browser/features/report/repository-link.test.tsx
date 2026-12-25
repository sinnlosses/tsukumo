import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  RepositoryFileLinkTarget,
  repositoryFileTarget,
} from "../../../../src/browser/features/report/repository-link.tsx"
import type { FileExcerpt } from "../../../../src/shared/repository/file-excerpt.ts"
import {
  stubRepositoryFileLink,
  type RepositoryFileLinkStub,
} from "../../../fixture/repository-file-link.tsx"

// `FILE_EXCERPT_PEEK_DELAY_MS` と同じ値。
const FILE_EXCERPT_PEEK_DELAY_MS = 500

const FILES = new Set(["src/fictional.ts"])

/** 架空の行 n の並び。3 行目だけ空行。 */
function fictionalLines(numbers: readonly number[]) {
  return numbers.map((number) => ({
    number,
    text: number === 3 ? "" : `架空の行 ${String(number)}`,
    truncated: false,
  }))
}

const WHOLE_FILE_20 = {
  kind: "whole-file",
  lines: fictionalLines(Array.from({ length: 20 }, (_, index) => index + 1)),
} as const satisfies FileExcerpt

type Harness = {
  readonly link: HTMLElement
  readonly opened: readonly string[]
  readonly requests: readonly unknown[]
}

let stub: RepositoryFileLinkStub | undefined

/** `candidate` を押せるパスにして描く。中身の手続きは `excerpt` を返す。 */
function renderLink(candidate: string, excerpt: FileExcerpt = WHOLE_FILE_20): Harness {
  const target = repositoryFileTarget(candidate, FILES)
  if (target === undefined) {
    throw new Error(`一覧に無い候補: ${candidate}`)
  }
  const current = stubRepositoryFileLink([...FILES], excerpt)
  stub = current
  render(
    current.wrap(
      <p>
        見て{" "}
        <RepositoryFileLinkTarget target={target} title={undefined} className="">
          {candidate}
        </RepositoryFileLinkTarget>{" "}
        を直した
      </p>,
    ),
  )
  return {
    link: screen.getByRole("button"),
    opened: current.opened,
    requests: current.excerptRequests,
  }
}

/**
 * フォーカスを入れる。キーボードで入ったフォーカスだけがブラウザで `:focus-visible` に当たるので、DOM の代役ではそれを差し替える。
 * 押して入るフォーカスは `pointer`。
 */
function focusBy(link: HTMLElement, input: "keyboard" | "pointer"): void {
  const matches = Element.prototype.matches.bind(link)
  vi.spyOn(link, "matches").mockImplementation((selector) =>
    selector === ":focus-visible" ? input === "keyboard" : matches(selector),
  )
  fireEvent.focus(link)
}

async function waitPeekDelay(ms: number = FILE_EXCERPT_PEEK_DELAY_MS): Promise<void> {
  await act(() => vi.advanceTimersByTimeAsync(ms))
}

/** 重ねて待ち、出た浮きを返す。 */
async function hoverUntilShown(link: HTMLElement): Promise<HTMLElement> {
  fireEvent.pointerEnter(link, { pointerType: "mouse" })
  await waitPeekDelay()
  return screen.getByRole("tooltip")
}

function headOf(peek: HTMLElement): string | null | undefined {
  return peek.querySelector('[id$="-head"]')?.textContent
}

function lineNumbersOf(peek: HTMLElement): readonly (string | null)[] {
  return [...peek.querySelectorAll("[data-line-number]")].map((cell) => cell.textContent)
}

/** 押せるパスの `aria-describedby` が指す要素の字。 */
function descriptionOf(link: HTMLElement): readonly (string | null | undefined)[] {
  return (link.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent)
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  stub?.restore()
  stub = undefined
  vi.useRealTimers()
})

describe("RepositoryFileLinkTarget（ファイルの中身の浮き）", () => {
  it("行番号つきのパスは、重ねて 500ms 経つと全文を浮かせて指した行に印を付け、頭の行に指した行と全行数を出す", async () => {
    const { link, requests } = renderLink("src/fictional.ts:12")

    fireEvent.pointerEnter(link, { pointerType: "mouse" })
    await waitPeekDelay(FILE_EXCERPT_PEEK_DELAY_MS - 1)
    expect(requests).toEqual([])
    expect(screen.queryByRole("tooltip")).toBeNull()

    await waitPeekDelay(1)
    expect(requests).toEqual([
      { kind: "lines", path: "src/fictional.ts", startLine: 12, endLine: 12 },
    ])
    const peek = screen.getByRole("tooltip")
    expect(headOf(peek)).toBe("src/fictional.ts · 12 行（全 20 行）")
    expect(lineNumbersOf(peek)).toHaveLength(20)
    const pointed = [...peek.querySelectorAll('[data-pointed="true"]')]
    expect(pointed).toHaveLength(1)
    // 印は行の字の外に置く（長い行で字を省いても印は残る）。
    expect(pointed[0]?.querySelector("[data-line-number]")?.textContent).toBe("12")
    expect(pointed[0]?.querySelector("[data-line-text]")?.textContent).toBe("架空の行 12")
    expect(pointed[0]?.querySelector("[data-line-mark]")?.textContent).toBe("← 12 行")
    // 説明は頭の行だけで、全文は読ませない。
    expect(descriptionOf(link)).toEqual(["src/fictional.ts · 12 行（全 20 行）"])
  })

  it("キーボードでフォーカスが入ったら 500ms で出る。範囲を指したら範囲をそのまま頼み、範囲の行すべてに印を付ける", async () => {
    const { link, requests } = renderLink("src/fictional.ts:11-13")

    focusBy(link, "keyboard")
    await waitPeekDelay(FILE_EXCERPT_PEEK_DELAY_MS - 1)
    expect(requests).toEqual([])
    await waitPeekDelay(1)

    expect(requests).toEqual([
      { kind: "lines", path: "src/fictional.ts", startLine: 11, endLine: 13 },
    ])
    const peek = screen.getByRole("tooltip")
    expect(headOf(peek)).toBe("src/fictional.ts · 11〜13 行（全 20 行）")
    expect(peek.querySelectorAll('[data-pointed="true"]')).toHaveLength(3)
  })

  it("行番号の無いパスも、重ねるかキーボードでフォーカスして 500ms でファイル全体を頼み、全文を行番号の列つきで出す", async () => {
    const { link, requests } = renderLink("src/fictional.ts")

    const peek = await hoverUntilShown(link)

    expect(requests).toEqual([{ kind: "file", path: "src/fictional.ts" }])
    expect(headOf(peek)).toBe("src/fictional.ts · 全 20 行")
    expect(lineNumbersOf(peek)).toEqual(Array.from({ length: 20 }, (_, index) => String(index + 1)))
    expect(peek.querySelectorAll('[data-pointed="true"]')).toHaveLength(0)
    expect(peek.querySelector("[data-line-mark]")).toBeNull()

    fireEvent.pointerLeave(link, { pointerType: "mouse" })
    focusBy(link, "keyboard")
    await waitPeekDelay()
    expect(requests).toHaveLength(2)
    expect(headOf(screen.getByRole("tooltip"))).toBe("src/fictional.ts · 全 20 行")
  })

  it("500 行を超えるファイルの行番号つきのパスは、抜き書きに全体は押して開く旨の1行を添える", async () => {
    const { link } = renderLink("src/fictional.ts:12", {
      kind: "excerpt",
      lines: fictionalLines([9, 10, 11, 12, 13, 14, 15]),
      lineCount: 1200,
    })

    const peek = await hoverUntilShown(link)

    expect(headOf(peek)).toBe("src/fictional.ts · 12 行（全 1,200 行）")
    expect(lineNumbersOf(peek)).toEqual(["9", "10", "11", "12", "13", "14", "15"])
    const note = "500 行を超えるので前後だけ出す。全体は押すとエディタで開く"
    expect(peek.querySelector("p")?.textContent).toBe(note)
    expect(descriptionOf(link)).toEqual(["src/fictional.ts · 12 行（全 1,200 行）", note])
  })

  it("500 行を超えるファイルの行番号の無いパスは、全行数と押すと開く案内だけを出す", async () => {
    const { link } = renderLink("src/fictional.ts", { kind: "too-many-lines", lineCount: 1200 })

    const peek = await hoverUntilShown(link)

    expect(headOf(peek)).toBe("src/fictional.ts · 全 1,200 行")
    expect(lineNumbersOf(peek)).toEqual([])
    expect(peek.querySelector("p")?.textContent).toBe(
      "500 行を超えるので中身は出さない。押すとエディタで開く",
    )
  })

  it("待っている間に外へ出たら読まない", async () => {
    const { link, requests } = renderLink("src/fictional.ts:12")

    fireEvent.pointerEnter(link, { pointerType: "mouse" })
    await waitPeekDelay(FILE_EXCERPT_PEEK_DELAY_MS / 2)
    fireEvent.pointerLeave(link, { pointerType: "mouse" })
    await waitPeekDelay()

    expect(requests).toEqual([])
    expect(screen.queryByRole("tooltip")).toBeNull()
  })

  it("浮きの上へポインタを動かしても閉じず、パスと浮きのどちらからも外れたら閉じる", async () => {
    const { link, requests } = renderLink("src/fictional.ts:12")
    const peek = await hoverUntilShown(link)

    fireEvent.pointerLeave(link, { pointerType: "mouse", relatedTarget: peek })
    expect(screen.queryByRole("tooltip")).toBe(peek)

    // 浮きからパスへ戻っても、閉じず待ち直さない。
    fireEvent.pointerLeave(peek, { pointerType: "mouse", relatedTarget: link })
    fireEvent.pointerEnter(link, { pointerType: "mouse" })
    await waitPeekDelay()
    expect(screen.queryByRole("tooltip")).toBe(peek)
    expect(requests).toHaveLength(1)

    fireEvent.pointerLeave(link, { pointerType: "mouse", relatedTarget: peek })
    fireEvent.pointerLeave(peek, { pointerType: "mouse", relatedTarget: document.body })
    expect(screen.queryByRole("tooltip")).toBeNull()
  })

  it("浮きの中の押下とスクロールでは閉じず、ページのスクロールで閉じる", async () => {
    const { link } = renderLink("src/fictional.ts:12")
    const peek = await hoverUntilShown(link)
    const code = peek.querySelector("pre")
    if (code === null) {
      throw new Error("行の箱が無い")
    }

    fireEvent.pointerDown(code, { pointerType: "mouse" })
    fireEvent.scroll(code)
    expect(screen.queryByRole("tooltip")).toBe(peek)

    fireEvent.scroll(document)
    expect(screen.queryByRole("tooltip")).toBeNull()
  })

  it("パスのフォーカスが浮きへ移っても閉じず、浮きから外へ移ると閉じる。外での押下でも閉じる", async () => {
    const { link } = renderLink("src/fictional.ts:12")

    focusBy(link, "keyboard")
    await waitPeekDelay()
    const peek = screen.getByRole("tooltip")
    fireEvent.blur(link, { relatedTarget: peek })
    expect(screen.queryByRole("tooltip")).toBe(peek)
    fireEvent.blur(peek, { relatedTarget: document.body })
    expect(screen.queryByRole("tooltip")).toBeNull()

    fireEvent.blur(link)
    focusBy(link, "keyboard")
    await waitPeekDelay()
    expect(screen.getByRole("tooltip")).not.toBeNull()
    fireEvent.pointerDown(document.body, { pointerType: "mouse" })
    expect(screen.queryByRole("tooltip")).toBeNull()
  })

  it("出た浮きは、外へ出る・フォーカスが外れる・Esc で閉じる", async () => {
    const { link } = renderLink("src/fictional.ts:12")

    fireEvent.pointerEnter(link, { pointerType: "mouse" })
    await waitPeekDelay()
    fireEvent.pointerLeave(link, { pointerType: "mouse" })
    expect(screen.queryByRole("tooltip")).toBeNull()

    focusBy(link, "keyboard")
    await waitPeekDelay()
    fireEvent.blur(link)
    expect(screen.queryByRole("tooltip")).toBeNull()

    focusBy(link, "keyboard")
    await waitPeekDelay()
    expect(screen.getByRole("tooltip")).not.toBeNull()
    fireEvent.keyDown(document, { key: "Escape" })
    expect(screen.queryByRole("tooltip")).toBeNull()
  })

  it("フォーカスが浮きの中にあるときに Esc で閉じたら、フォーカスをパスへ戻し、浮きは出直さない", async () => {
    const { link, requests } = renderLink("src/fictional.ts:12")

    focusBy(link, "keyboard")
    await waitPeekDelay()
    const peek = screen.getByRole("tooltip")
    act(() => {
      peek.focus()
    })
    expect(screen.queryByRole("tooltip")).toBe(peek)

    fireEvent.keyDown(document, { key: "Escape" })
    expect(screen.queryByRole("tooltip")).toBeNull()
    expect(document.activeElement).toBe(link)
    await waitPeekDelay()
    expect(screen.queryByRole("tooltip")).toBeNull()
    expect(requests).toHaveLength(1)
  })

  it("触れて（touch）押したときは、重なりと押下で入るフォーカスのどちらでも浮きを出さず、今どおり裸のパスで開く", async () => {
    const { link, requests, opened } = renderLink("src/fictional.ts:12")

    // 叩いたときの順。フォーカスは pointerup のあとの互換の mousedown で入る。
    fireEvent.pointerEnter(link, { pointerType: "touch" })
    fireEvent.pointerDown(link, { pointerType: "touch" })
    fireEvent.pointerUp(link, { pointerType: "touch" })
    fireEvent.mouseDown(link)
    focusBy(link, "pointer")
    fireEvent.mouseUp(link)
    fireEvent.click(link)
    await waitPeekDelay()

    expect(requests).toEqual([])
    expect(screen.queryByRole("tooltip")).toBeNull()
    expect(opened).toEqual(["src/fictional.ts"])
  })

  it("マウスで重ねたまま押して入るフォーカスでは待ちを始め直さず、重ねてからの 500ms で出る", async () => {
    const { link, requests, opened } = renderLink("src/fictional.ts:12")

    fireEvent.pointerEnter(link, { pointerType: "mouse" })
    await waitPeekDelay(300)
    fireEvent.pointerDown(link, { pointerType: "mouse" })
    focusBy(link, "pointer")
    fireEvent.pointerUp(link, { pointerType: "mouse" })
    fireEvent.click(link)
    expect(opened).toEqual(["src/fictional.ts"])

    await waitPeekDelay(FILE_EXCERPT_PEEK_DELAY_MS - 300)
    expect(requests).toHaveLength(1)
    expect(screen.getByRole("tooltip")).not.toBeNull()
  })

  it("ダイアログの中のパスの浮きは、ダイアログの中に出す", async () => {
    const { link } = renderLink("src/fictional.ts")
    const dialog = document.createElement("dialog")
    dialog.open = true
    // React の描く根ごとダイアログへ移す（子だけを移すと外すときに落ちる）。
    dialog.append(link.closest("body > div") ?? link)
    document.body.append(dialog)

    const peek = await hoverUntilShown(link)

    expect(dialog.contains(peek)).toBe(true)
    cleanup()
    dialog.remove()
  })

  it("マウスで押して外で離したあとでも、キーボードでフォーカスを入れ直せば出る", async () => {
    const { link, requests } = renderLink("src/fictional.ts:12")

    // 押して入ったフォーカスでは待たない。離すのは要素の外なので pointerup は届かない。
    fireEvent.pointerDown(link, { pointerType: "mouse" })
    focusBy(link, "pointer")
    fireEvent.pointerLeave(link, { pointerType: "mouse" })
    fireEvent.pointerUp(document.body, { pointerType: "mouse" })
    await waitPeekDelay()
    expect(requests).toEqual([])

    fireEvent.blur(link)
    focusBy(link, "keyboard")
    await waitPeekDelay()
    expect(requests).toHaveLength(1)
    expect(screen.getByRole("tooltip")).not.toBeNull()
  })

  it("指した行がいまのファイルに無ければ、無いことを出し、全行数は頭の行に出す", async () => {
    const { link } = renderLink("src/fictional.ts:40", { kind: "out-of-range", lineCount: 20 })

    focusBy(link, "keyboard")
    await waitPeekDelay()

    const peek = screen.getByRole("tooltip")
    expect(headOf(peek)).toBe("src/fictional.ts · 40 行（全 20 行）")
    expect(peek.querySelector("p")?.textContent).toBe("40 行目はいまのファイルに無い")
  })

  it("読めなかったときは浮きを出さない", async () => {
    const { link, requests } = renderLink("src/fictional.ts:12", {
      kind: "unavailable",
      reason: "unreadable",
    })

    focusBy(link, "keyboard")
    await waitPeekDelay()

    expect(requests).toHaveLength(1)
    expect(screen.queryByRole("tooltip")).toBeNull()
  })
})

describe("repositoryFileTarget", () => {
  it.each([
    ["末尾の行", "src/fictional.ts:12", { kind: "lines", startLine: 12, endLine: 12 }],
    ["行と桁", "src/fictional.ts:12:5", { kind: "lines", startLine: 12, endLine: 12 }],
    ["範囲", "src/fictional.ts:10-14", { kind: "lines", startLine: 10, endLine: 14 }],
    ["行の無いパス", "src/fictional.ts", { kind: "none" }],
    ["0 行目", "src/fictional.ts:0", { kind: "none" }],
    ["終わりが頭より前の範囲", "src/fictional.ts:14-10", { kind: "none" }],
  ])("%s は裸のパスで照合して指した行にする", (_, candidate, pointed) => {
    expect(repositoryFileTarget(candidate, FILES)).toEqual({ path: "src/fictional.ts", pointed })
  })

  it("一覧に無いパスは押せない", () => {
    expect(repositoryFileTarget("src/missing.ts:12", FILES)).toBeUndefined()
  })
})
