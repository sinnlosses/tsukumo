// 文・並び・注記・ファイル・コード・フェーズ・確度つきの主張・原因の連鎖・停止の状況・手順・逃げ道の部品の形。

import { sortBy } from "remeda"
import { z } from "zod"

import { partCardNote } from "./part-card-note.ts"
import { aside, fold, inlineText, nonEmpty, omittable } from "./report-block-field.ts"
import { REPORT_CHECK_STATUSES } from "./report-check-view.ts"
import { MAX_ITEM_LABEL } from "./report-limit.ts"

export const textBlockSchema = z.object({
  kind: z.literal("text"),
  text: partCardNote(
    inlineText,
    "地の文。1段落1話題。結論に効く数が3つ以上並び前後か推移を見せるなら stats",
  ),
  fold,
  aside,
})

export const listBlockSchema = z.object({
  kind: z.literal("list"),
  style: partCardNote(
    z.enum(["bullet", "ordered", "check", "flow", "cards"]),
    "bullet は発見の一覧（項目ごとに言うことが2つ以上なら表）/ ordered は順番に意味がある手順 / check は済み（done）と未了が混じる並び。未了は done: false と書く / " +
      "flow はフェーズごとに文が要る一本道（A → B → C と書かず項目をフェーズにする。フェーズの名前が短い一本道・分岐・合流・戻りがあるなら graph）/ " +
      "cards は読む順・因果の無い2〜4枚の並列（label 必須）",
  ),
  items: z
    .array(
      z.object({
        label: partCardNote(
          omittable(inlineText, ""),
          `箇条の中の名前（「名前: 説明」と text に書かず、名前をここに分ける。${String(MAX_ITEM_LABEL)}字以内）。名前と値だけの並びは descriptionList`,
        ),
        text: inlineText,
        done: partCardNote(
          z.boolean().optional(),
          "true は済み・false は未了。省けば印なし（中黒）",
        ),
        source: partCardNote(
          omittable(inlineText, ""),
          "flow のみ。フェーズの出どころの1行（ファイル名・コマンド名など。80字以内）",
        ),
        branch: partCardNote(
          omittable(inlineText, ""),
          "flow のみ。フェーズの分岐の1文（「違反あり → 差し戻し」など。120字以内）",
        ),
        branchTone: partCardNote(
          omittable(z.enum(["ok", "warn", "ng"]), "warn"),
          "flow のみ。branch の判定（ok は通る・warn は注意・ng は止まる。省略は warn）",
        ),
      }),
    )
    .min(1),
  fold,
  aside,
})

const REPORT_NOTE_TONES = ["info", "warn", "ng", "ask", "memo"] as const

export const noteBlockSchema = z.object({
  kind: z.literal("note"),
  tone: partCardNote(
    z.enum(REPORT_NOTE_TONES),
    "info は結論 / warn は注意 / ng は異常 / ask は答えの出ていない問い（確かめていないことは claims） / memo は覚え書き",
  ),
  text: partCardNote(
    inlineText,
    "読み飛ばされると困る一文。種別を言う語（「注意:」など）は書かない。隣接させない・見出しの直後に置かない（戻せない操作の warn / ng は隣接と見出しの直後が例外）",
  ),
  fold,
  aside,
})

export const codeBlockSchema = z
  .object({
    kind: z.literal("code"),
    language: z.string(),
    path: partCardNote(
      omittable(z.string(), ""),
      "実物の一部を引くときだけ付ける（cwd からの相対パスか絶対パス。`~` は使わない）。" +
        "中身がそのファイルの連続した一部と一致しないと差し戻される。案には付けない",
    ),
    source: z.string(),
    marks: omittable(z.array(z.object({ lines: z.string(), label: z.string() })), []),
    fold,
    aside,
  })
  .describe(
    "コード・コマンド・エラー文・そのまま伝達する前提の文章（デザインの依頼文・コミットメッセージの案など）。" +
      "部品にはクリックでクリップボードへ写せるボタンが付く",
  )

const REPORT_CLAIM_CERTAINTIES = ["confirmed", "inferred", "unverified"] as const

type ReportClaimCertainty = (typeof REPORT_CLAIM_CERTAINTIES)[number]

const MIN_CLAIM_ITEMS = 1

export function hasClaimQuestion(item: { readonly question: string }): boolean {
  return item.question.trim() !== ""
}

/** `Claims` の項目を描く順（確定 → 推測 → 未確認。同じ確度の中は書いた順）に並べる。 */
export function claimsInCertaintyOrder<T extends { readonly certainty: ReportClaimCertainty }>(
  items: readonly T[],
): readonly T[] {
  return sortBy(items, (item) => REPORT_CLAIM_CERTAINTIES.indexOf(item.certainty))
}

export const claimsBlockSchema = z
  .object({
    kind: z.literal("claims"),
    items: partCardNote(
      z
        .array(
          z
            .object({
              claim: inlineText,
              certainty: z.enum(REPORT_CLAIM_CERTAINTIES),
              basis: omittable(inlineText, ""),
              howToVerify: partCardNote(
                omittable(inlineText, ""),
                "確定でなければ書く。繰り返せる手順を1文で",
              ),
              question: partCardNote(omittable(inlineText, ""), "この所見が答える問いの1文"),
              source: partCardNote(
                omittable(inlineText, ""),
                "出どころ（path:line・URL・{{cite: …}}）。Report.sources の出典は id を素で書かず {{cite: id}} で指す。問いを持つ確定の項目は必須",
              ),
            })
            .refine(hasRequiredSource, {
              message: "question を持つ確定の項目は source に出どころを書く",
              path: ["source"],
            }),
        )
        .min(MIN_CLAIM_ITEMS),
      "10件まで",
    ),
    fold,
    aside,
  })
  .describe(
    "確認していないこと・推測を、主張ごとに確度・根拠・確認方法で1行ずつ書く。確定でない項目は howToVerify を書く。テスト・型検査の結果は checks。" +
      "全部の項目に question を書くと問いごとの所見として Report.figure に置ける",
  )

function hasRequiredSource(item: {
  readonly certainty: ReportClaimCertainty
  readonly question: string
  readonly source: string
}): boolean {
  return !hasClaimQuestion(item) || item.certainty !== "confirmed" || item.source.trim() !== ""
}

export const causeChainBlockSchema = z
  .object({
    kind: z.literal("causeChain"),
    title: inlineText,
    symptom: z.object({
      text: nonEmpty(z.string().trim()),
      evidence: nonEmpty(z.string().trim()),
    }),
    links: partCardNote(
      z
        .array(
          z.object({
            text: nonEmpty(z.string().trim()),
            evidence: nonEmpty(z.string().trim()),
            certainty: z.enum(REPORT_CLAIM_CERTAINTIES),
            howToVerify: partCardNote(
              omittable(inlineText, ""),
              "確定でなければ書く。繰り返せる手順を1文で",
            ),
          }),
        )
        .min(1)
        .max(6),
      "症状に近い段から順に 1〜6 段。最後の段が根本の原因",
    ),
    fix: partCardNote(
      z
        .object({
          text: nonEmpty(z.string().trim()),
          evidence: omittable(inlineText, ""),
          state: z.enum(["done", "proposed"]),
        })
        .optional(),
      "done は実施済み・proposed は提案。対処が無ければ省く",
    ),
    ruledOut: partCardNote(
      omittable(
        z.array(
          z.object({
            hypothesis: nonEmpty(z.string().trim()),
            reason: nonEmpty(z.string().trim()),
          }),
        ),
        [],
      ),
      "調べて外した仮説と外したわけ。無ければ省く",
    ),
    fold,
    aside,
  })
  .describe(
    "症状から根本の原因までの連鎖をステップごとの根拠と確度で並べる。試行した手の順と成否は Trace、名前のつながりは Graph、連鎖に入らない未確認の点は Claims",
  )

const MAX_REVIEW_FINDINGS = 12

// 書き手が付けた囲みのバッククォートは入力の境界で外す（描く側がコードの字で描くので、残すと二重になる）。
const reviewLocationSchema = z
  .string()
  .transform((text) =>
    text
      .trim()
      .replace(/^`+|`+$/g, "")
      .trim(),
  )
  .refine((text) => text.length > 0 && !/[\r\n]/.test(text), {
    message: "location は改行を含まない素の1行（path:line か path）にする",
  })

export const reviewFindingsBlockSchema = z
  .object({
    kind: z.literal("reviewFindings"),
    title: inlineText,
    items: partCardNote(
      z
        .array(
          z.object({
            severity: z.enum(["major", "minor"]),
            title: nonEmpty(z.string().trim()),
            location: partCardNote(
              reviewLocationSchema,
              "path:line か path の素の1行。バッククォートで囲まない。欠けた要件の指摘は要件の出どころ",
            ),
            detail: partCardNote(omittable(inlineText, ""), "なぜ問題か・影響。無ければ省く"),
            reproduction: partCardNote(
              omittable(z.string(), ""),
              "再現の入力と観察した結果の複数行。checks に入れずここに書く。無ければ省く",
            ),
            state: z.enum(["open", "fixed"]),
          }),
        )
        .min(1)
        .max(
          MAX_REVIEW_FINDINGS,
          `items は ${String(MAX_REVIEW_FINDINGS)} 件まで（軽微をまとめるか、セクションの Table に回す）`,
        ),
      "major は直すまでマージを勧めない・minor はマージを止めない。state は open 未対応・fixed 直した。重さごとの件数は描く側が数えるので keyFigures に書かない。マージの可否は結論の1文に書く",
    ),
    dismissed: partCardNote(
      omittable(
        z.array(
          z.object({
            title: nonEmpty(z.string().trim()),
            reason: nonEmpty(z.string().trim()),
          }),
        ),
        [],
      ),
      "直さないと決めたもの（調べて問題でないと判断した疑い・採らないと決めた指摘）と理由。採否は fixed と dismissed で書き、Decisions を使わない。無ければ省く",
    ),
    fold,
    aside,
  })
  .describe(
    "コードレビューの指摘を重さ・場所・内容・再現・扱いで並べる。件数は描く側が数える。論点ごとの決定は Decisions、確度つきの所見は Claims",
  )

const HALT_POINT_STEP_COUNT_MESSAGE = "steps は 2〜8 段階にする（1 段階なら省く）"

export const haltPointBlockSchema = z
  .object({
    kind: z.literal("haltPoint"),
    stoppedAt: nonEmpty(z.string().trim()),
    cause: nonEmpty(z.string().trim()),
    evidence: nonEmpty(z.string().trim()),
    kept: partCardNote(z.array(nonEmpty(z.string().trim())), "無ければ空の並び []"),
    reverted: partCardNote(z.array(nonEmpty(z.string().trim())), "無ければ空の並び []"),
    needs: partCardNote(
      nonEmpty(z.string().trim()),
      "再開の条件を1文。利用者が選ぶ・頼むことは favor にも書く",
    ),
    steps: partCardNote(
      omittable(
        z
          .array(
            z.object({
              name: nonEmpty(z.string().trim()),
              state: z.enum(["done", "stopped", "todo"]),
            }),
          )
          .max(8, HALT_POINT_STEP_COUNT_MESSAGE)
          .superRefine(addHaltPointStepIssues),
        [],
      ),
      "止めた段階を含む段階の並び（2〜8）。state は done 済み・stopped 停止・todo 未着手。stopped はちょうど 1 つで、前は done・後は todo。無ければ省く",
    ),
    fold,
    aside,
  })
  .describe(
    "途中で停止した位置・原因と根拠・残したものと戻したもの・再開の条件。試行した手の順と成否は Trace、狙いと今の対は Compare",
  )

// 空の並びは省いた値なので落とさない（下限を `.min` で書くと、読んだ値の読み直しで落ちる）。
function addHaltPointStepIssues(
  steps: readonly { readonly state: "done" | "stopped" | "todo" }[],
  context: z.core.$RefinementCtx,
): void {
  if (steps.length === 0) return
  if (steps.length === 1) {
    context.addIssue({ code: "custom", message: HALT_POINT_STEP_COUNT_MESSAGE, path: [] })
  }
  if (steps.filter((step) => step.state === "stopped").length !== 1) {
    context.addIssue({
      code: "custom",
      message: "steps は止めた段階だけをちょうど 1 つ stopped にする",
      path: [],
    })
    return
  }
  const stoppedIndex = steps.findIndex((step) => step.state === "stopped")
  steps.forEach((step, index) => {
    const position = `steps の${String(index + 1)}段階目は止めた段階より`
    if (index < stoppedIndex && step.state !== "done") {
      context.addIssue({
        code: "custom",
        message: `${position}前なので done にする`,
        path: [index, "state"],
      })
    }
    if (index > stoppedIndex && step.state !== "todo") {
      context.addIssue({
        code: "custom",
        message: `${position}後なので todo にする`,
        path: [index, "state"],
      })
    }
  })
}

const PROCEDURE_STEP_COUNT_MESSAGE =
  "steps は 2〜12 件にする（超えるなら段階ごとにスライドを分ける）"

const MAX_PROCEDURE_STEPS = 12

const MAX_PROCEDURE_FAILURES = 3

// 描く側はコマンドに切った結果だけを出すので、切ると落ちる行のある字は入力で差し戻す。
const procedureCommandSchema = z
  .string()
  .trim()
  .refine((text) => !/^[ \t]*(?:\$ )?[ \t]*#/m.test(text), {
    message: "command に `#` で始まる行は書けない（描かれない）。注釈は detail に書く",
  })
  // `<<<`（ヒアストリング）は1行で済むので通す。
  .refine((text) => !/(?<!<)<<(?!<)-?[ \t]*\\?["']?[A-Za-z_]/.test(text), {
    message: "command にヒアドキュメントは書けない。複数行の構文は Code に書く",
  })

// 省略と `""` は通し、書いた字が空白だけのものは落とす（`trim` は検査の後に掛かる）。
const procedureBackToSchema = z
  .string()
  .refine((text) => text === "" || text.trim() !== "", {
    message: "backTo を空白だけにしない。戻り先が無ければ省く",
  })
  .trim()

const procedureFailureSchema = z.object({
  symptom: partCardNote(nonEmpty(z.string().trim()), "読み手に見える症状（エラー文など）"),
  remedy: nonEmpty(z.string().trim()),
  command: partCardNote(
    omittable(procedureCommandSchema, ""),
    "対処のコマンド。書き方は手順の command",
  ),
  backTo: partCardNote(
    omittable(procedureBackToSchema, ""),
    "対処のあとに戻る、前の手順の title と同じ字。その手順からやり直すなら省く",
  ),
})

export const procedureBlockSchema = z
  .object({
    kind: z.literal("procedure"),
    steps: z
      .array(
        z.object({
          title: partCardNote(nonEmpty(z.string().trim()), "何をするかの1文。番号は書かない"),
          when: partCardNote(
            omittable(z.string().trim(), ""),
            "この手順を行う条件（「1.x が入っているときだけ」）。必ず行うなら省く",
          ),
          irreversible: partCardNote(omittable(z.boolean(), false), "true は実行すると戻せない"),
          detail: partCardNote(omittable(inlineText, ""), "実行の前に読む説明"),
          command: partCardNote(
            omittable(procedureCommandSchema, ""),
            "シェルのコマンド。`$` を付けず1行に1つ（行末の `\\` で続けてよい）。`#` で始まる行とヒアドキュメントは落とされる（注釈は detail、複数行の構文と設定ファイルの中身は Code）",
          ),
          expected: partCardNote(omittable(inlineText, ""), "成功したときの見え方"),
          failures: partCardNote(
            omittable(
              z
                .array(procedureFailureSchema)
                .max(
                  MAX_PROCEDURE_FAILURES,
                  `failures は ${String(MAX_PROCEDURE_FAILURES)} 件まで`,
                ),
              [],
            ),
            "失敗時の対処",
          ),
          duration: partCardNote(
            omittable(z.string().trim(), ""),
            "所要（「約3分」）。待つ手順にだけ書く",
          ),
          result: partCardNote(
            z.enum(REPORT_CHECK_STATUSES).optional(),
            "もう実行した手順の結果。まだの手順では省く",
          ),
        }),
      )
      .min(2, PROCEDURE_STEP_COUNT_MESSAGE)
      .max(MAX_PROCEDURE_STEPS, PROCEDURE_STEP_COUNT_MESSAGE)
      .superRefine(addProcedureBackToIssues),
    fold,
    aside,
  })
  .describe(
    "読み手が実行する手順を、条件・コマンド・成功時・失敗時の対処ごと1か所に並べる。番号は描く側が振る。順番だけの並びは ItemList、実行し終えた手の成否は Trace、道筋の分かれる手順は Graph",
  )

// 戻り先は番号でなく題で指すので、前の手順のうち同じ題がちょうど1つであることを確かめる。
function addProcedureBackToIssues(
  steps: readonly {
    readonly title: string
    readonly failures: readonly { readonly backTo: string }[]
  }[],
  context: z.core.$RefinementCtx,
): void {
  steps.forEach((step, index) => {
    step.failures.forEach((failure, failureIndex) => {
      const targets = steps.slice(0, index).filter((previous) => previous.title === failure.backTo)
      if (failure.backTo !== "" && targets.length !== 1) {
        context.addIssue({
          code: "custom",
          message: `steps の${String(index + 1)}件目の backTo は、それより前にあるちょうど1つの手順の title と同じ字にする`,
          path: [index, "failures", failureIndex, "backTo"],
        })
      }
    })
  })
}

export const quoteBlockSchema = z.object({
  kind: z.literal("quote"),
  text: inlineText,
  source: omittable(inlineText, ""),
  fold,
  aside,
})

export const descriptionListBlockSchema = z.object({
  kind: z.literal("descriptionList"),
  items: partCardNote(
    z
      .array(
        z.object({
          term: partCardNote(inlineText, "名前"),
          description: partCardNote(inlineText, "値"),
        }),
      )
      .min(1),
    "見出し行の要らない名前と値の対（設定・環境・前提）。列が3つ以上か見出し行が要るなら table",
  ),
  fold,
  aside,
})

export const markdownBlockSchema = z.object({
  kind: z.literal("markdown"),
  markdown: partCardNote(z.string(), "どの部品にも当てはまらない記法（ラベル badge など）だけ"),
  fold,
  aside,
})
