// 次に起こすときの初期値をホームの状態ファイル（`~/.tsukumo/state.json`）に覚える。
// 覚えるのは5つ。直前まで出していたキャラクターパックの名前と、新しいセッションの既定（モデル・effort・許可モード・図の既定・本文の組み方）と、裏方の問い合わせ4つのモデルと、話しかける間合い（待ちの一言・進み具合の催促）と、歯車の見た目と演出の設定（`GearPreferences` の5欄）。
//
// 状態ファイルに触るのはここだけ。
// 書き込みがファイル丸ごとの置き換えなので、別々のモジュールから書くと、後から書いたほうが相手の欄を消す。
// だから読むのも書くのもここに閉じ、書くときはファイルの生の中身を読み直して対象の欄だけを差し替える。
// 版の違う tsukumo が同じファイルを書くので、知らない欄と読めない欄も生のまま残す。
// ファイルが読めない（権限が無い・JSON が壊れている・オブジェクトでない）ときは書き込みをすべて断る。
// 読めた分で上書きすると、覚えた設定が黙って消えるため。ファイルが無いのは「まだ何も覚えていない」で、最初に書いたときに作る。
//
// 選択そのものはセッション限り（起こし直すと初期値に戻る／帯で変えた値はそのセッション限り）だが、次に起こすときの初期値としてはここに残る。
//
// 保存するのはパックの名前と既定だけ。会話に関わる値をここに混ぜない。

import { z } from "zod"

import {
  BUILTIN_BACKGROUND_MODELS,
  backgroundModelsSchema,
  type BackgroundModels,
} from "../../../shared/session/background-model.ts"
import {
  foldGearPreferences,
  pickStoredGearPreferences,
  type FoldedGearPreferences,
  type GearPreferenceChange,
  type StoredGearPreferences,
} from "../../../shared/session/gear-preference.ts"
import {
  BUILTIN_SESSION_DEFAULT,
  sessionDefaultSchema,
  type SessionDefault,
} from "../../../shared/session/session-default.ts"
import {
  BUILTIN_SPEAKING_PACE,
  speakingPaceSchema,
  type SpeakingPace,
} from "../../../shared/session/speaking-pace.ts"
import { parseJsonWith } from "../../../shared/utils/parse-json.ts"
import { readJsonFile, writeJsonFile } from "../../adapter/lib/json-file.ts"
import { readTextFile } from "../../adapter/lib/optional-file.ts"
import { tsukumoHomePath } from "../../adapter/tsukumo-home.ts"

const recordSchema = z.record(z.string(), z.unknown())

/** 覚えたキャラクターは既定値を持たないので、3組の表とは別に読む。 */
const characterStateSchema = z.object({ character: z.string() })

// 各欄が fieldwise なのでどんな中身でもこの parse は落ちない。fieldwise でない欄を足さない。
const rememberedGroupsSchema = z.object({
  sessionDefault: fieldwise(sessionDefaultSchema, BUILTIN_SESSION_DEFAULT),
  backgroundModels: fieldwise(backgroundModelsSchema, BUILTIN_BACKGROUND_MODELS),
  speakingPace: fieldwise(speakingPaceSchema, BUILTIN_SPEAKING_PACE),
})

/**
 * 読み出した状態ファイル。
 * 欄が `| undefined` なのは外の世界を写した直後だから（`docs/coding-standards.md`「「無いかもしれない」値」の例外1）。
 * 畳むのは読む関数の出口で、ここから外へは `| undefined` のまま出ない。
 */
type RememberedState = StoredGearPreferences & {
  readonly character?: string
  readonly sessionDefault: SessionDefault
  readonly backgroundModels: BackgroundModels
  readonly speakingPace: SpeakingPace
}

/**
 * 覚えた名前を読む。ファイルが無い・JSON が壊れている・形が違うときは undefined（呼び出し側が同梱の既定へ落ちる）。
 * 指すパックが一覧に無いかどうかは呼び出し側の判断で、ここでは確かめない。
 * `path` で差し替えられるのは保存先だけ（テストがホームを汚さないため）。
 */
export function readRememberedCharacter(path: string = defaultStatePath()): string | undefined {
  return readState(path).character
}

/**
 * 覚えた「新しいセッションの既定」を読む。
 * 欄が無い・壊れている・知らない値の欄は、その欄だけ同梱の既定（`BUILTIN_SESSION_DEFAULT`）。
 * 起動が前提不足で止まらないように、「必ず値がある」型で返す。
 */
export function readRememberedSessionDefault(path: string = defaultStatePath()): SessionDefault {
  return readState(path).sessionDefault
}

/**
 * 覚えた「裏方のモデル」を読む。
 * 欄が無い・壊れている・知らない値の役は、その役だけ同梱の既定（`BUILTIN_BACKGROUND_MODELS`）。
 */
export function readRememberedBackgroundModels(
  path: string = defaultStatePath(),
): BackgroundModels {
  return readState(path).backgroundModels
}

/**
 * 覚えた「話しかける間合い」を読む。
 * 欄が無い・壊れている・知らない値の欄は、その欄だけ同梱の既定（`BUILTIN_SPEAKING_PACE`）。
 */
export function readRememberedSpeakingPace(path: string = defaultStatePath()): SpeakingPace {
  return readState(path).speakingPace
}

/** 覚えた3組（新しいセッションの既定・裏方のモデル・話しかける間合い）を1回の読みで読む（畳み方は組ごとの読みと同じ）。 */
export function readRememberedDefaults(
  path: string = defaultStatePath(),
): Pick<RememberedState, "sessionDefault" | "backgroundModels" | "speakingPace"> {
  const { sessionDefault, backgroundModels, speakingPace } = readState(path)
  return { sessionDefault, backgroundModels, speakingPace }
}

/**
 * 覚えた「歯車の見た目と演出の設定」を読む。
 * 欄が無い・壊れている・知らない値の欄は、その欄だけ同梱の既定（`BUILTIN_GEAR_PREFERENCES`）にし、`stored` を偽にする。
 */
export function readRememberedGearPreferences(
  path: string = defaultStatePath(),
): FoldedGearPreferences {
  return foldGearPreferences(readJsonFile(path))
}

/**
 * 覚えた「歯車の見た目と演出の設定」を1欄だけ書く（失敗の扱いは {@link writeRememberedCharacter} と同じ）。
 * ほかの欄は読み直した値のまま残すので、別のページが古い値でほかの欄を上書きしない。
 */
export function writeRememberedGearPreference(
  change: GearPreferenceChange,
  path: string = defaultStatePath(),
): boolean {
  return writeState(change.field, change.value, path)
}

/**
 * 覚えた名前を書き、書けたかを返す。読めない状態ファイルには書かずに false を返し、例外は投げない。
 * ディレクトリが無ければ作る。
 */
export function writeRememberedCharacter(
  character: string,
  path: string = defaultStatePath(),
): boolean {
  return writeState("character", character, path)
}

/** 覚えた「新しいセッションの既定」のうち変えた欄だけを書く（重ね方は {@link writeGroup}、失敗の扱いは {@link writeRememberedCharacter} と同じ）。 */
export function writeRememberedSessionDefault(
  change: Partial<SessionDefault>,
  path: string = defaultStatePath(),
): boolean {
  return writeGroup("sessionDefault", change, path)
}

/** 覚えた「裏方のモデル」のうち変えた役だけを書く（{@link writeRememberedSessionDefault} と同じ）。 */
export function writeRememberedBackgroundModels(
  change: Partial<BackgroundModels>,
  path: string = defaultStatePath(),
): boolean {
  return writeGroup("backgroundModels", change, path)
}

/** 覚えた「話しかける間合い」のうち変えた欄だけを書く（{@link writeRememberedSessionDefault} と同じ）。 */
export function writeRememberedSpeakingPace(
  change: Partial<SpeakingPace>,
  path: string = defaultStatePath(),
): boolean {
  return writeGroup("speakingPace", change, path)
}

/** 状態ファイルを読む。読めない欄はその欄だけ同梱の既定か undefined にする（ファイルごと捨てない）。 */
function readState(path: string): RememberedState {
  const parsed = readJsonFile(path)
  const raw = recordSchema.safeParse(parsed)
  const character = characterStateSchema.safeParse(parsed)
  return {
    ...pickStoredGearPreferences(parsed),
    ...rememberedGroupsSchema.parse(raw.success ? raw.data : {}),
    character: character.success ? character.data.character : undefined,
  }
}

/** 組を欄ごとに読み、欠けた・読めない欄だけ `builtin` の値にする。組の中の知らない欄は落ちる。 */
function fieldwise<S extends z.ZodObject>(schema: S, builtin: z.output<S>) {
  return z.preprocess((raw) => {
    const source = recordSchema.safeParse(raw)
    const fallback = recordSchema.parse(builtin)
    return Object.fromEntries(
      Object.entries(schema.shape).map(([key, field]) => {
        const value = source.success ? source.data[key] : undefined
        return [key, field.safeParse(value).success ? value : fallback[key]]
      }),
    )
  }, schema)
}

/**
 * 状態ファイルの1欄だけを差し替えて書き、書けたかを返す。
 * 土台はファイルの生の中身なので、知らない欄・読めない欄も読む側の正規化を通さず生のまま残る。
 */
function writeState<Field extends keyof RememberedState>(
  field: Field,
  value: Required<RememberedState>[Field],
  path: string,
): boolean {
  const base = writableState(path)
  return base !== undefined && writeJsonFile(path, { ...base, [field]: value })
}

/**
 * 組の欄のうち変えた欄だけを、書く直前の生の組（record でなければ空）に重ねて書き、書けたかを返す。
 * 触っていない欄・組の中の知らない欄と知らない値は生のまま残るので、別の部屋や版の違う tsukumo が書いた欄を古い値で戻さない。
 */
function writeGroup<Group extends keyof z.output<typeof rememberedGroupsSchema>>(
  group: Group,
  change: Partial<RememberedState[Group]>,
  path: string,
): boolean {
  const base = writableState(path)
  if (base === undefined) {
    return false
  }
  const raw = recordSchema.safeParse(base[group])
  return writeJsonFile(path, { ...base, [group]: { ...(raw.success ? raw.data : {}), ...change } })
}

/** 書き込みの土台にする状態ファイルの生の中身。無ければ空、読めなければ undefined（書き込みを断る）。 */
function writableState(path: string): Readonly<Record<string, unknown>> | undefined {
  const file = readTextFile(path)
  switch (file.kind) {
    case "absent":
      return {}
    case "unreadable":
      return undefined
    case "read":
      return parseJsonWith(recordSchema, file.content)
  }
}

/** 既定の保存先。ホームの場所は `tsukumoHomePath` が持つ（呼んだときだけ読む）。 */
function defaultStatePath(): string {
  return tsukumoHomePath("rememberedDefault")
}
