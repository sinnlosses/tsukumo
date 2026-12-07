// docs/history/mockup/ の見本の項目ごとに、どのテキストからも指されない画像と、
// テキストが出す画像の名前のうち指す先の画像が無いものを数える純粋関数。
// 項目は docs/history/mockup/ の直下の名前で、直下の画像ファイルはそれ自体が1項目。

import { unique } from "remeda"

type TrackedFile = { readonly path: string; readonly bytes: number }

type ReferenceText = { readonly path: string; readonly content: string }

export type MockupEntryAudit = {
  readonly entry: string
  readonly unreferencedImages: readonly TrackedFile[]
  readonly missingImageNames: readonly string[]
}

type LocatedText = ReferenceText & { readonly entry?: string }

type LocatedImage = {
  readonly file: TrackedFile
  readonly name: string
  readonly entry?: string
}

const MOCKUP_DIRECTORY = "docs/history/mockup/"

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp"] as const

const REFERENCE_TEXT_EXTENSIONS = [
  ".html",
  ".md",
  ".css",
  ".js",
  ".mjs",
  ".json",
  ".ts",
  ".tsx",
  ".svg",
  ".txt",
  ".yaml",
  ".yml",
  ".toml",
] as const

const IMAGE_EXTENSION_ALTERNATION = IMAGE_EXTENSIONS.join("|")
const IMAGE_PATH = new RegExp(`\\.(?:${IMAGE_EXTENSION_ALTERNATION})$`, "iu")
const IMAGE_NAME = new RegExp(`[\\w.-]+\\.(?:${IMAGE_EXTENSION_ALTERNATION})`, "giu")

/** 画像の名前を探すテキストとして読むファイルかどうか。 */
export function isReferenceTextPath(path: string): boolean {
  return REFERENCE_TEXT_EXTENSIONS.some((extension) => path.endsWith(extension))
}

/**
 * 見本の項目ごとの、参照の無い画像と存在しない画像の名前。
 * 両方とも空の項目と除外した項目は出さず、項目の名前の順に並べる。
 * 除外した項目の画像とテキストも、ほかの項目の判定には使う。 */
export function auditMockupImageReferences(input: {
  readonly trackedFiles: readonly TrackedFile[]
  readonly texts: readonly ReferenceText[]
  readonly excludedEntries: readonly string[]
}): readonly MockupEntryAudit[] {
  const images = input.trackedFiles
    .filter((file) => IMAGE_PATH.test(file.path))
    .map((file) => ({ file, name: baseName(file.path), ...entryField(file.path) }))
  const texts = input.texts.map((text) => ({ ...text, ...entryField(text.path) }))
  const entries = unique([...images, ...texts].flatMap(({ entry }) => entry ?? [])).toSorted()
  return entries
    .filter((entry) => !input.excludedEntries.includes(entry))
    .map((entry) => ({
      entry,
      unreferencedImages: unreferencedImagesOf(entry, images, texts),
      missingImageNames: missingImageNamesOf(entry, images, texts),
    }))
    .filter((audit) => audit.unreferencedImages.length > 0 || audit.missingImageNames.length > 0)
}

function unreferencedImagesOf(
  entry: string,
  images: readonly LocatedImage[],
  texts: readonly LocatedText[],
): readonly TrackedFile[] {
  const reachingTexts = texts.filter((text) => reachesEntry(text, entry))
  return images
    .filter((image) => image.entry === entry)
    .filter((image) => !reachingTexts.some((text) => pointsTo(text, image)))
    .map((image) => image.file)
}

function missingImageNamesOf(
  entry: string,
  images: readonly LocatedImage[],
  texts: readonly LocatedText[],
): readonly string[] {
  return unique(
    texts
      .filter((text) => text.entry === entry)
      .flatMap((text) =>
        [...text.content.matchAll(IMAGE_NAME)]
          .map(([name]) => name)
          .filter((name) => !images.some((image) => image.name === name && pointsTo(text, image))),
      ),
  )
}

function pointsTo(text: LocatedText, image: LocatedImage): boolean {
  return (
    text.content.includes(image.name) &&
    (image.entry === undefined || reachesEntry(text, image.entry))
  )
}

function reachesEntry(text: LocatedText, entry: string): boolean {
  return text.entry === entry || text.content.includes(entry)
}

function entryField(path: string): { readonly entry?: string } {
  if (!path.startsWith(MOCKUP_DIRECTORY)) {
    return {}
  }
  const [entry] = path.slice(MOCKUP_DIRECTORY.length).split("/")
  return entry === undefined ? {} : { entry }
}

function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1)
}
