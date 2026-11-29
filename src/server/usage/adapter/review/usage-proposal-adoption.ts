// 採用の控えの一覧。次の見直しで前後を比べるまで残す。
//
// 会話の文面と提案の文の欄は入れない（入る欄は UsageProposalAdoption の型が決める）。
//
// ファイルに触るのはここだけ。置き場は `~/.tsukumo/usage-proposal-adoptions.json`。

import { z } from "zod"

import {
  USAGE_PROPOSAL_FOLLOW_UPS,
  USAGE_PROPOSAL_KINDS,
  usageProposalKey,
} from "../../../../shared/usage/usage-proposal.ts"
import { versionedJsonFile } from "../../../adapter/lib/json-file.ts"
import { tsukumoHomePath } from "../../../adapter/tsukumo-home.ts"
import type { UsageProposalAdoption } from "../../core/review/usage-proposal-adoption-record.ts"

/** ファイルの形の版。形を変えたら上げる。 */
const USAGE_PROPOSAL_ADOPTION_FORMAT_VERSION = 1 satisfies number

const usageProposalAdoptionSchema = z.object({
  kind: z.enum(USAGE_PROPOSAL_KINDS),
  target: z.string(),
  metric: z.object({ label: z.string(), unit: z.string() }),
  value: z.number(),
  days: z.number(),
  adoptedAt: z.number(),
  via: z.enum(USAGE_PROPOSAL_FOLLOW_UPS),
})

const usageProposalAdoptionFileSchema = z.object({
  adoptions: z.array(usageProposalAdoptionSchema),
})

/**
 * 採用の控えを読む。ファイルが無い・壊れている・版や形が違うときは空（一度も採用していないのと同じ扱い）。
 *
 * `path` の既定は {@link usageProposalAdoptionPath}。
 */
export function readUsageProposalAdoptions(
  path: string = usageProposalAdoptionPath(),
): readonly UsageProposalAdoption[] {
  return usageProposalAdoptionFile(path).read()?.adoptions ?? []
}

/**
 * 控えを1件足す。同じ識別子（`usageProposalKey`）が入っていれば、それを外して後のほうを残す。
 * 失敗しても例外を投げない。
 */
export function writeUsageProposalAdoption(
  adoption: UsageProposalAdoption,
  path: string = usageProposalAdoptionPath(),
): void {
  const key = usageProposalKey(adoption)
  const others = readUsageProposalAdoptions(path).filter(
    (existing) => usageProposalKey(existing) !== key,
  )
  usageProposalAdoptionFile(path).write({ adoptions: [...others, adoption] })
}

/** 識別子（`usageProposalKey`）の集合に当たる控えを外す。失敗しても例外を投げない。 */
export function removeUsageProposalAdoptions(
  keys: readonly string[],
  path: string = usageProposalAdoptionPath(),
): void {
  const remaining = readUsageProposalAdoptions(path).filter(
    (existing) => !keys.includes(usageProposalKey(existing)),
  )
  usageProposalAdoptionFile(path).write({ adoptions: remaining })
}

function usageProposalAdoptionFile(path: string) {
  return versionedJsonFile({
    version: USAGE_PROPOSAL_ADOPTION_FORMAT_VERSION,
    schema: usageProposalAdoptionFileSchema,
    path,
  })
}

/** 書き込んでよいのはこの1ファイルだけ。 */
function usageProposalAdoptionPath(): string {
  return tsukumoHomePath("usageProposalAdoption")
}
