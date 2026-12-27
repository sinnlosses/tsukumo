// 受付から来た課題の依頼の文。カードと詳細を開いたときに課題1件ずつ運び、一覧には載せない。

import { z } from "zod"

export const intakeRequestSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("known"), text: z.string() }),
  z.object({ kind: z.literal("none") }),
])

export type IntakeRequest = z.infer<typeof intakeRequestSchema>
