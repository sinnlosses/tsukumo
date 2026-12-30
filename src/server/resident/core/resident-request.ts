// 端末からサーバへの頼みと、その答えの形。

import { z } from "zod"

import type { SessionCensus } from "../../../shared/session/session-census.ts"
import { type SessionSlot, sessionSlotSchema } from "../../../shared/session/session-slot.ts"

export const RESIDENT_PATH = "/resident"

/** `env` は打った端末の環境。認証情報が入りうるので、答え・ログ・診断に値を写さない。 */
export const residentRequestSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("add"),
    cwd: z.string().min(1),
    env: z.record(z.string(), z.string()),
  }),
  z.object({ kind: z.literal("survey") }),
  z.object({ kind: z.literal("stop") }),
])

export type ResidentRequest = z.infer<typeof residentRequestSchema>

/** ページを前に出した結果。`skipped` は、設定が前に出さないことを選んでいるので何もしなかった。 */
export type ViewPresentation =
  | { readonly kind: "presented" }
  | { readonly kind: "skipped" }
  | { readonly kind: "failed"; readonly reason: string }

export type ResidentAnswer =
  | {
      readonly kind: "added"
      readonly slot: SessionSlot
      /** 起動トークンと、加えた件の番号が入った URL。 */
      readonly url: string
      readonly view: ViewPresentation
    }
  /** すでにセッションがあるので、`add` を頼まれても加えずにページだけを前に出した。`url` に件の番号は入らない。 */
  | { readonly kind: "kept"; readonly url: string; readonly view: ViewPresentation }
  | { readonly kind: "refused"; readonly reason: string }
  | { readonly kind: "surveyed"; readonly census: SessionCensus }
  /** サーバが終わる途中。`add` への答えなら、件は残らない。 */
  | { readonly kind: "stopping" }

const viewPresentationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("presented") }),
  z.object({ kind: z.literal("skipped") }),
  z.object({ kind: z.literal("failed"), reason: z.string() }),
])

/** 入口が答えを読む形。入口とサーバの版は違いうる。 */
export const residentAnswerSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("added"),
    slot: sessionSlotSchema,
    url: z.string(),
    view: viewPresentationSchema,
  }),
  z.object({ kind: z.literal("kept"), url: z.string(), view: viewPresentationSchema }),
  z.object({ kind: z.literal("refused"), reason: z.string() }),
  z.object({
    kind: z.literal("surveyed"),
    // `intake` を返さない版のサーバがある。
    census: z.object({ working: z.number(), awaiting: z.number(), intake: z.number().default(0) }),
  }),
  z.object({ kind: z.literal("stopping") }),
]) satisfies z.ZodType<ResidentAnswer>

/** 頼み1つを受けて答える。投げない。 */
export type ReceiveResidentRequest = (request: ResidentRequest) => Promise<ResidentAnswer>
