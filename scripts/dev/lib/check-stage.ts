// `pnpm run check` が打つフェーズの並び（`--full` の有無と変えたファイルから決める）と、その中で直列に走らせる組を決める。

import { isDocumentOnlyChange } from "./document-change.ts"

export type Stage = {
  readonly name: string
  /** `pnpm run <name>` のあとに渡す引数。 */
  readonly args: readonly string[]
  /** worker の数と JSON レポートを渡して走らせる重いフェーズか（軽いフェーズと同時に起こす）。 */
  readonly heavy: boolean
  /** 型のプログラムを読むフェーズか。読むフェーズどうしは同じ検証の中で直列に走らせる。 */
  readonly loadsTypeProgram: boolean
}

export const E2E_BAIL_COUNT = 3

/** `--full` で打つ全フェーズ。計画で落としたフェーズを `unobserved` と知らせるときの基準。 */
export const FULL_STAGE_NAMES = [
  "typecheck",
  "lint",
  "architecture-map",
  "format:check",
  "token-limit",
  "test",
  "test:e2e",
] as const

/** 文書だけの変更でも打つ、ファイルの大きさの上限の検査。 */
const TOKEN_LIMIT_STAGE: Stage = {
  name: "token-limit",
  args: [],
  heavy: false,
  loadsTypeProgram: false,
}

/** `files` は流す E2E のファイル（空なら全件）。 */
export function e2eStage(files: readonly string[]): Stage {
  return {
    name: "test:e2e",
    args: [...files, `--max-failures=${E2E_BAIL_COUNT}`],
    heavy: true,
    loadsTypeProgram: false,
  }
}

/** 文書だけの変更で打つ文書の検査。 */
export const DOCUMENT_CHECK_TEST_PATHS = ["test/document/", "test/scripts/document/"] as const

export type StagePlan = {
  readonly stages: readonly Stage[]
  /** フェーズの選び方を知らせる1行（無ければ空）。 */
  readonly notice: string
}

/** 単体のフェーズを関連のテストに絞るときの、`pnpm run test` への先頭の引数。 */
export const RELATED_FLAG = "--related"

/** `--related` のあとに置くと、規約のテストから unused-export の検査を外す。 */
export const WITHOUT_UNUSED_EXPORT_FLAG = "--without-unused-export"

/** 立てると vitest の設定が unused-export の規約のテストを外す。 */
export const WITHOUT_UNUSED_EXPORT_ENV = "TSUKUMO_WITHOUT_UNUSED_EXPORT"

const CODE_DIRECTORIES = ["src/", "test/", "scripts/"]

/**
 * `changedPaths` が空なら変えたファイルを集められなかったものとして扱う。
 * `chooseE2eStages` は E2E のフェーズを選ぶ呼び出しで、文書だけの変更では呼ばない。
 */
export function planStages(
  changedPaths: readonly string[],
  chooseE2eStages: () => readonly Stage[],
  forceFull: boolean,
): StagePlan {
  if (isDocumentOnlyChange(changedPaths)) {
    return {
      stages: [
        { name: "format:check", args: [], heavy: false, loadsTypeProgram: false },
        TOKEN_LIMIT_STAGE,
        {
          name: "test:document",
          args: DOCUMENT_CHECK_TEST_PATHS,
          heavy: false,
          loadsTypeProgram: false,
        },
      ],
      notice: "文書だけの変更のため format:check・token-limit と文書の検査だけを打つ",
    }
  }
  const codePaths = forceFull ? [] : changedPaths.filter(isCodePath)
  const narrowed = codePaths.length > 0
  return {
    stages: [
      { name: "typecheck", args: [], heavy: false, loadsTypeProgram: true },
      { name: "lint", args: [], heavy: false, loadsTypeProgram: true },
      { name: "architecture-map", args: [], heavy: false, loadsTypeProgram: false },
      { name: "format:check", args: [], heavy: false, loadsTypeProgram: false },
      TOKEN_LIMIT_STAGE,
      {
        name: "test",
        args: narrowed ? [RELATED_FLAG, ...codePaths] : [],
        heavy: true,
        loadsTypeProgram: false,
      },
      ...chooseE2eStages(),
    ],
    notice: narrowed ? "単体は変えたファイルに関連するものだけ" : "",
  }
}

/** 検証の錠の中で走らせる組（型のプログラムを読む組と重いフェーズ）と、錠を待たない組に分ける。 */
export function groupStagesByLock(stages: readonly Stage[]): {
  readonly locked: readonly (readonly Stage[])[]
  readonly free: readonly (readonly Stage[])[]
} {
  const requiresLock = (stage: Stage) => stage.heavy || stage.loadsTypeProgram
  return {
    locked: groupSerialStages(stages.filter(requiresLock)),
    free: groupSerialStages(stages.filter((stage) => !requiresLock(stage))),
  }
}

export function isCodePath(path: string): boolean {
  return CODE_DIRECTORIES.some((directory) => path.startsWith(directory))
}

function groupSerialStages(stages: readonly Stage[]): readonly (readonly Stage[])[] {
  const serial = stages.filter((stage) => stage.loadsTypeProgram)
  const firstSerialIndex = stages.findIndex((stage) => stage.loadsTypeProgram)
  return stages.flatMap((stage, index) => {
    if (!stage.loadsTypeProgram) {
      return [[stage]]
    }
    return index === firstSerialIndex ? [serial] : []
  })
}
