// ワークフローの設定コマンド（`tw config --schema`・`tw config --json`・`tw config set`）の出力を、画面に見せる形へ畳む。
// 欄の名前・値の語彙・既定は schema が言うものだけを使い、ここには書かない。

import { uniqueBy } from "remeda"
import { z } from "zod"

import { parseJsonWith } from "../../../shared/utils/parse-json.ts"
import {
  workflowEntriesSchema,
  type WorkflowEntry,
  type WorkflowSettingChange,
  type WorkflowSettingField,
  type WorkflowSettingRepository,
  type WorkflowSettingSection,
  type WorkflowSettingUnavailableReason,
  type WorkflowSettingView,
} from "../../../shared/workflow-setting/workflow-setting.ts"

/** `tw` を1回起こした結果。起動できなかった（ENOENT）ときだけ `missing`、時間内に返らず止めたときだけ `timeout`。 */
export type TwOutcome =
  | { readonly kind: "missing" }
  | { readonly kind: "timeout" }
  | {
      readonly kind: "ran"
      readonly exitCode: number
      readonly stdout: string
      readonly stderr: string
    }

/** 設定コマンドを打つ口（中身は配線が渡す）。 */
export type TwConfigPort = {
  readonly schema: () => Promise<TwOutcome>
  readonly config: () => Promise<TwOutcome>
  readonly entries: () => Promise<TwOutcome>
  readonly set: (key: string, value: string) => Promise<TwOutcome>
}

/** どの `tw` を呼び、どのリポジトリの設定か。 */
export type WorkflowSettingPlace = {
  readonly worktreeName: string
  /** `tw` が言う `.tw/config.toml` の相対パス（リポジトリの根から）を絶対パスにする。 */
  readonly configPathOf: (relativePath: string) => string
  /** 呼ぶ `tw` の場所。見つからないときに画面へ出す。 */
  readonly twLocation: string
}

/** `tw` が設定のファイルを言わないうちに使う相対パス（設定コマンドの既定の保存先）。 */
const DEFAULT_CONFIG_PATH = ".tw/config.toml"

const EXIT_CONFIG_MISSING = 6
const EXIT_CONFIG_INVALID = 3
const EXIT_USAGE = 2

const SET_TIMEOUT_MESSAGE = "tw が時間内に返らなかった。書けたかは分からない"

const configOutputSchema = z.object({
  config: z.string(),
  keys: z.array(z.object({ key: z.string(), value: z.unknown() })),
})

const conditionSchema = z.object({ key: z.string(), values: z.array(z.string()) })

// 見せ方の属性（`groups`・`group`・`when`・`off`）は、形が違えば無いものとして読み、面ごと読めなくはしない。
const presentationShape = {
  group: z.string().optional().catch(undefined),
  when: conditionSchema.optional().catch(undefined),
}

const stepsEntrySchema = z.object({
  key: z.string(),
  label: z.string(),
  description: z.string(),
  kind: z.literal("steps"),
  default: z.array(z.string()),
  values: z.array(
    z.object({
      value: z.string(),
      label: z.string(),
      // 古い `tw` は返さない。`fieldOf` が `label` で埋める。
      title: z.string().optional(),
      description: z.string(),
    }),
  ),
  ...presentationShape,
})

const choiceEntrySchema = z.object({
  key: z.string(),
  label: z.string(),
  description: z.string(),
  kind: z.literal("choice"),
  default: z.string(),
  values: z.array(z.object({ value: z.string(), label: z.string(), description: z.string() })),
  ...presentationShape,
})

const commandEntrySchema = z.object({
  key: z.string(),
  label: z.string(),
  description: z.string(),
  kind: z.literal("command"),
  default: z.string(),
  ...presentationShape,
  // 空の文字列は `tw config set` が受けないので、打たない値になれない。
  off: z.string().min(1).optional().catch(undefined),
})

const readonlyEntrySchema = z.object({
  key: z.string(),
  label: z.string(),
  description: z.string(),
  kind: z.literal("readonly"),
  ...presentationShape,
})

const READABLE_KINDS: readonly string[] = ["steps", "choice", "command", "readonly"]

type SchemaEntry =
  | z.infer<typeof stepsEntrySchema>
  | z.infer<typeof choiceEntrySchema>
  | z.infer<typeof commandEntrySchema>
  | z.infer<typeof readonlyEntrySchema>

// 読まない `kind` の欄は、中身を見ずに読み飛ばす。
const otherKindEntrySchema = z
  .object({ kind: z.string().refine((kind) => !READABLE_KINDS.includes(kind)) })
  .transform(() => undefined)

const groupSchema = z.object({ id: z.string(), label: z.string(), note: z.string().optional() })

type SchemaGroup = z.infer<typeof groupSchema>

// `when` はここで1度だけ確かめ、ここを出た schema の `when` はどれも使える条件。
const configSchemaSchema = z
  .object({
    schema: z.literal(2),
    groups: z.array(groupSchema).optional().catch(undefined),
    keys: z.array(
      z.union([
        stepsEntrySchema,
        choiceEntrySchema,
        commandEntrySchema,
        readonlyEntrySchema,
        otherKindEntrySchema,
      ]),
    ),
  })
  .transform((parsed) => {
    const keys = parsed.keys.filter((entry): entry is SchemaEntry => entry !== undefined)
    return {
      groups: parsed.groups ?? [],
      keys: keys.map((entry) => withCheckedCondition(entry, keys)),
    }
  })

const entriesOutputSchema = z.object({ entries: workflowEntriesSchema })

type ConfigSchema = z.infer<typeof configSchemaSchema>

/** 欄の形と今の値を読み、面に出すものを返す。例外を投げない。 */
export async function readWorkflowSetting(
  port: TwConfigPort,
  place: WorkflowSettingPlace,
): Promise<WorkflowSettingView> {
  const outcome = await port.schema()
  if (outcome.kind === "missing") {
    return unavailable(place, "tw-missing", place.twLocation)
  }
  if (outcome.kind === "timeout") {
    return unavailable(place, "timeout", "")
  }
  const parsed = parseConfigSchema(outcome)
  if (parsed.kind === "unavailable") {
    return unavailable(place, parsed.reason, parsed.detail)
  }
  return foldConfig(await port.config(), parsed.schema, place)
}

/** 起動できる入口のスキルを読む。`tw` が無い・古い・出力が読めないときは空で、例外を投げない。 */
export async function readWorkflowEntries(port: TwConfigPort): Promise<readonly WorkflowEntry[]> {
  const outcome = await port.entries()
  if (outcome.kind !== "ran" || outcome.exitCode !== 0) {
    return []
  }
  const parsed = parseJsonWith(entriesOutputSchema, outcome.stdout)
  return parsed === undefined ? [] : parsed.entries
}

/** 欄1つを書き、読み直した面か、ワークフローが断った理由を返す。例外を投げない。 */
export async function changeWorkflowSetting(
  port: TwConfigPort,
  place: WorkflowSettingPlace,
  key: string,
  value: string,
): Promise<WorkflowSettingChange> {
  const outcome = await port.set(key, value)
  if (outcome.kind === "missing") {
    return { kind: "view", view: unavailable(place, "tw-missing", place.twLocation) }
  }
  if (outcome.kind === "timeout") {
    return { kind: "failed", key, message: SET_TIMEOUT_MESSAGE }
  }
  if (outcome.exitCode === EXIT_CONFIG_MISSING) {
    return { kind: "view", view: unavailable(place, "config-missing", "") }
  }
  if (outcome.exitCode === 0) {
    return { kind: "view", view: await readWorkflowSetting(port, place) }
  }
  return { kind: "failed", key, message: reasonOf(outcome) }
}

type ParsedConfigSchema =
  | { readonly kind: "read"; readonly schema: ConfigSchema }
  | {
      readonly kind: "unavailable"
      readonly reason: WorkflowSettingUnavailableReason
      readonly detail: string
    }

// 版の判定は形を問わず `schema` の数だけで行い、形の検査（`configSchemaSchema`）はその後に行う。
const schemaVersionSchema = z.object({ schema: z.number() })

const SCHEMA_VERSION = 2

function parseConfigSchema(outcome: TwOutcome & { readonly kind: "ran" }): ParsedConfigSchema {
  if (outcome.exitCode === EXIT_USAGE) {
    return { kind: "unavailable", reason: "schema-outdated", detail: "" }
  }
  if (outcome.exitCode !== 0) {
    return {
      kind: "unavailable",
      reason: "schema-failed",
      detail: `終了コード ${String(outcome.exitCode)}${firstStderrLine(outcome)}`,
    }
  }
  const version = parseJsonWith(schemaVersionSchema, outcome.stdout)?.schema
  if (version !== undefined && version !== SCHEMA_VERSION) {
    return {
      kind: "unavailable",
      reason: version < SCHEMA_VERSION ? "schema-outdated" : "schema-newer",
      detail: "",
    }
  }
  const schema = parseJsonWith(configSchemaSchema, outcome.stdout)
  return schema === undefined
    ? { kind: "unavailable", reason: "schema-unreadable", detail: "" }
    : { kind: "read", schema }
}

function firstStderrLine(outcome: TwOutcome & { readonly kind: "ran" }): string {
  const line = outcome.stderr.split("\n").find((text) => text.trim() !== "")
  return line === undefined ? "" : `: ${line.trim()}`
}

// 指す先の `when` は確かめる前の値で見る。自分を指す条件と鎖になった条件は、これで外れる。
function withCheckedCondition(entry: SchemaEntry, entries: readonly SchemaEntry[]): SchemaEntry {
  const { when } = entry
  if (when === undefined) {
    return entry
  }
  const target = entries.find((other) => other.key === when.key)
  const values =
    target?.kind === "choice" && target.when === undefined
      ? when.values.filter((value) => target.values.some((choice) => choice.value === value))
      : []
  return values.length === 0
    ? { ...entry, when: undefined }
    : { ...entry, when: { key: when.key, values } }
}

function stepsOf(raw: unknown, fallback: readonly string[]): readonly string[] {
  const parsed = z.array(z.string()).safeParse(raw)
  return parsed.success ? parsed.data : fallback
}

function exitReasonOf(exitCode: number): string {
  if (exitCode === EXIT_CONFIG_INVALID) {
    return "設定ファイルが不正で、tw が読めない"
  }
  if (exitCode === EXIT_USAGE) {
    return "tw が config --json を知らない古い版"
  }
  return `終了コード ${String(exitCode)}`
}

function foldConfig(
  outcome: TwOutcome,
  schema: ConfigSchema,
  place: WorkflowSettingPlace,
): WorkflowSettingView {
  if (outcome.kind === "missing") {
    return unavailable(place, "tw-missing", place.twLocation)
  }
  if (outcome.kind === "timeout") {
    return unavailable(place, "timeout", "")
  }
  if (outcome.exitCode === EXIT_CONFIG_MISSING) {
    return unavailable(place, "config-missing", "")
  }
  if (outcome.exitCode !== 0) {
    return unavailable(place, "config-unreadable", exitReasonOf(outcome.exitCode))
  }
  const config = parseJsonWith(configOutputSchema, outcome.stdout)
  if (config === undefined) {
    return unavailable(place, "config-unreadable", "tw config --json の出力が JSON として読めない")
  }
  const values = new Map(config.keys.map((entry) => [entry.key, entry.value] as const))
  return {
    kind: "available",
    repository: repositoryOf(place, config.config),
    sections: sectionsOf(
      schema.groups,
      schema.keys.map((entry) => ({
        group: entry.group,
        field: fieldOf(entry, values.get(entry.key)),
      })),
    ),
  }
}

function sectionsOf(
  groups: readonly SchemaGroup[],
  entries: readonly { readonly group?: string; readonly field: WorkflowSettingField }[],
): readonly WorkflowSettingSection[] {
  const tableGroups = uniqueBy(groups, (group) => group.id)
  const ids = new Set(tableGroups.map((group) => group.id))
  const sections: readonly WorkflowSettingSection[] = [
    {
      heading: { kind: "none" },
      fields: entries
        .filter((entry) => entry.group === undefined || !ids.has(entry.group))
        .map((entry) => entry.field),
    },
    ...tableGroups.map((group) => ({
      heading: {
        kind: "shown" as const,
        label: group.label,
        ...(group.note === undefined ? {} : { note: group.note }),
      },
      fields: entries.filter((entry) => entry.group === group.id).map((entry) => entry.field),
    })),
  ]
  return sections.filter((section) => section.fields.length > 0)
}

function fieldOf(entry: SchemaEntry, raw: unknown): WorkflowSettingField {
  const head = {
    key: entry.key,
    label: entry.label,
    description: entry.description,
    ...(entry.when === undefined ? {} : { when: entry.when }),
  }
  switch (entry.kind) {
    case "steps":
      return {
        kind: "steps",
        ...head,
        values: entry.values.map((choice) => ({
          value: choice.value,
          label: choice.label,
          title: choice.title ?? choice.label,
          description: choice.description,
        })),
        current: stepsOf(raw, entry.default),
      }
    case "choice":
      return {
        kind: "choice",
        ...head,
        values: entry.values,
        current: textOf(raw, entry.default),
      }
    case "command":
      return {
        kind: "command",
        ...head,
        current: textOf(raw, entry.default),
        ...(entry.off === undefined ? {} : { off: entry.off }),
      }
    case "readonly":
      return { kind: "readonly", ...head, current: displayOf(raw) }
  }
}

function textOf(raw: unknown, fallback: string): string {
  return typeof raw === "string" ? raw : fallback
}

const NO_VALUE_TEXT = "-"

function displayOf(raw: unknown): string {
  if (raw === undefined || raw === null) {
    return NO_VALUE_TEXT
  }
  if (typeof raw === "string") {
    return raw
  }
  if (typeof raw === "number" || typeof raw === "boolean") {
    return String(raw)
  }
  if (Array.isArray(raw)) {
    return raw.length === 0 ? NO_VALUE_TEXT : raw.map(displayOf).join(", ")
  }
  return JSON.stringify(raw)
}

function unavailable(
  place: WorkflowSettingPlace,
  reason: WorkflowSettingUnavailableReason,
  detail: string,
): WorkflowSettingView {
  return {
    kind: "unavailable",
    repository: repositoryOf(place, DEFAULT_CONFIG_PATH),
    reason,
    detail,
  }
}

function repositoryOf(
  place: WorkflowSettingPlace,
  relativeConfigPath: string,
): WorkflowSettingRepository {
  return { worktreeName: place.worktreeName, configPath: place.configPathOf(relativeConfigPath) }
}

/** `tw` が言った理由の1行（stderr の最初の行）。何も言わなければ終了コード。 */
function reasonOf(outcome: TwOutcome & { readonly kind: "ran" }): string {
  const line = outcome.stderr.split("\n").find((text) => text.trim() !== "")
  return line === undefined ? `終了コード ${String(outcome.exitCode)}` : line.trim()
}
