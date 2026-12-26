import postcss from "postcss"
import { unique } from "remeda"
import { describe, expect, it } from "vitest"

import {
  descendants,
  literalString,
  objectField,
  stringField,
} from "../../scripts/dev/lib/ast-node.ts"
import { listSourceFiles, parseSourceProgram, readSourceFile, SRC_ROOT } from "./source-file.ts"

const GLOBAL_CONDITIONS = {
  "(max-width: 760px)": "狭い画面。4領域を並べず縦1列にする",
  "(max-width: 760px) and (pointer: coarse)": "触る狭い画面。仮想キーボードが出うる",
  "(min-width: 761px)": "広い画面",
  "(max-width: 760px) and (height < 386px)":
    "低い窓。頭を画面の外へ送り出せるようにする（narrow-screen.md「背が低いときの配分」）",
  "(max-width: 760px) and (height < 560px)":
    "狭い画面で背が低い。カードがあれば立ち絵の段を畳み、無ければ顔の輪と2行の吹き出しに縮める（narrow-screen.md「背が低いときの配分」）",
  print: "印刷。セッションのサイドバーと、そのぶんの左の余白を出さない",
} as const satisfies Record<string, string>

const NON_BOUNDARY_FEATURES = new Set([
  "forced-colors",
  "prefers-reduced-motion",
  "hover",
  "prefers-color-scheme",
])

const LOCAL_CONDITIONS = {
  "(max-width: 640px)": {
    "browser/components/page/character/components/character-create/character-create.module.css":
      "キャラクターの作成の格子を1列に折る幅。760px に寄せると 641〜760px で2列が1列に変わる",
  },
  "(max-width: 430px)": {
    "browser/components/page/conversation/components/work-strip/work-strip.module.css":
      "狭い画面の頭で使用量のカードと並ぶプログレスバーの、間隔と左の余白を詰める幅",
  },
  "(max-width: 420px)": {
    "browser/components/page/token-usage/token-usage.module.css":
      "760px 以下で2列に折った使用量の札を、さらに1列に折る幅",
    "browser/components/page/token-usage/components/context-usage-card/context-usage-card.module.css":
      "760px 以下で2列に折ったコンテキストの凡例を、さらに1列に折る幅",
  },
  "(max-width: 421px)": {
    "browser/components/frame/screen-nav/components/screen-nav-session-tag.module.css":
      "帯から札を落とす幅。screen-nav-character-picker の頭の1行と組で出し入れする",
    "browser/components/frame/screen-nav/components/screen-nav-character-picker.module.css":
      "帯から落ちた札の代わりに、選択メニューの頭で部屋の名前と短縮IDを出す幅。screen-nav-session-tag と組",
    "browser/components/frame/screen-nav/screen-nav.module.css":
      "頭の1段目の列の間を詰め、サイドバーを開くボタン・顔・門を1行に収める幅。screen-nav-gate と組",
    "browser/components/frame/screen-nav/components/screen-nav-gate.module.css":
      "頭の1段目に収まらないぶんだけ門を縮める幅。screen-nav と組",
  },
  "(max-width: 379px)": {
    "browser/components/page/conversation/components/work-strip/work-strip.module.css":
      "頭で使用量のカードと並ぶプログレスバーから「手順」の山形を落とす幅",
    "browser/features/run-setting/run-setting-select.module.css":
      "短い語を足した札を1行に収めるために、開く印を落とす幅",
  },
  "(min-width: 761px) and (max-width: 840px)": {
    "browser/components/frame/screen-nav/components/screen-nav-session-tag.module.css":
      "字つきの門と並べると部屋の名前が短縮IDに重なる幅。部屋の名前とプロジェクト名を落とす",
  },
  "(min-width: 761px) and (max-width: 940px)": {
    "browser/components/frame/screen-nav/components/screen-nav-gate.module.css":
      "帯の左端の答え待ちの件数・名乗り・字つきの門が1行に収まらない幅。件数が出ているあいだだけ門の字を落とす",
  },
  "(min-width: 761px) and (height < 560px)": {
    "browser/components/page/conversation/components/conversation-layout/breakpoint/wide.css":
      "背の低い広い窓で、答え待ちの札があるあいだ声の帯の席を畳む（inquiry.md「背の低い広い窓の配分」）",
  },
  "screen and (max-width: 760px)": {
    "browser/components/page/conversation/components/main-view/turn-card/report-head.css":
      "狭い画面の上端のチップが終わり方を言うので最新のレポートのバッジを隠す。印刷する紙にはチップが無いので画面に限る",
  },
  "(min-width: 561px)": {
    "browser/components/frame/screen-nav/components/settings-nav-chip.module.css":
      "狭い幅の設定の札の帯で、札が左・探す欄が右の1行に並べられる幅。これより狭いと探す欄が上・札が下の2段にする",
  },
  "(max-width: 760px) and (max-height: 760px)": {
    "browser/components/page/conversation/components/main-view/welcome/welcome.css":
      "高さの低いスマホの迎える場面で、案内の文を畳み開始ボタンを題の右に置く",
  },
} as const satisfies Record<string, Record<string, string>>

const SCRIPT_COPIES = {
  "browser/hooks/use-phone-width.ts#PHONE_QUERY": "(max-width: 760px)",
  "browser/components/page/conversation/components/dispatch/hooks/use-composer-focus.ts#TOUCH_PHONE_QUERY":
    "(max-width: 760px) and (pointer: coarse)",
} as const satisfies Record<string, keyof typeof GLOBAL_CONDITIONS>

const SINGLE_FEATURE = /^\(([a-z-]+): [a-z-]+\)$/

describe("`@media` の条件", () => {
  it("CSS の条件は、全体の境界・境界でない特性・局所の例外の許可表のどれかに当たる", () => {
    const localPairs = listSourceFiles(SRC_ROOT, SRC_ROOT, [".css"]).flatMap((relPath) =>
      mediaConditionsOf(readSourceFile(relPath))
        .filter((condition) => !isSharedCondition(condition))
        .map((condition) => pairOf(condition, relPath)),
    )
    const allowedPairs = Object.entries(LOCAL_CONDITIONS).flatMap(([condition, files]) =>
      Object.keys(files).map((relPath) => pairOf(condition, relPath)),
    )

    expect(frozenDiff(unique(localPairs), allowedPairs)).toEqual({ added: [], stale: [] })
  })

  it("JavaScript の写しは、許可表の全体の境界と同じ字", () => {
    const copied = Object.fromEntries(
      Object.keys(SCRIPT_COPIES).map((copy) => [copy, scriptConstantOf(copy)]),
    )

    expect(copied).toEqual(SCRIPT_COPIES)
  })
})

function mediaConditionsOf(css: string): readonly string[] {
  const conditions: string[] = []
  postcss.parse(css).walkAtRules("media", (rule) => {
    conditions.push(rule.params.replace(/\s+/g, " ").trim())
  })
  return conditions
}

function isSharedCondition(condition: string): boolean {
  if (Object.hasOwn(GLOBAL_CONDITIONS, condition)) {
    return true
  }
  const feature = SINGLE_FEATURE.exec(condition)?.[1]
  return feature !== undefined && NON_BOUNDARY_FEATURES.has(feature)
}

function pairOf(condition: string, relPath: string): string {
  return `src/${relPath}: ${condition}`
}

function frozenDiff(
  found: readonly string[],
  allowed: readonly string[],
): { readonly added: readonly string[]; readonly stale: readonly string[] } {
  return {
    added: found.filter((pair) => !allowed.includes(pair)),
    stale: allowed.filter((pair) => !found.includes(pair)),
  }
}

function scriptConstantOf(copy: string): string | undefined {
  const separator = copy.indexOf("#")
  const relPath = copy.slice(0, separator)
  const name = copy.slice(separator + 1)
  const declarator = descendants(parseSourceProgram(readSourceFile(relPath), relPath)).find(
    (node) =>
      stringField(node, "type") === "VariableDeclarator" &&
      stringField(objectField(node, "id"), "name") === name,
  )
  return literalString(objectField(declarator, "init"))
}
