// 依頼に添えた画像と文書の見せ方。文書の札は押しても開かない（中身を画面へ配らない）。送る前は入力欄の中の小さな札、送ったあとは依頼に付くコピー。
//
// 札もコピーも、押すと原寸を拡大して見られる。
// 押せる場所は絵（タッチ端末で虫眼鏡が見えていなくても、押せば同じに開く）で、札にはもう1つ `×`（外す）がある。
// 原寸の出どころは2つで、
//
// - 札: 送る前なので原寸はブラウザのメモリにある（サーバへは取りに行かない）
// - コピー: 記録に載っているのはコピーと id だけなので、押したときに id でサーバの格納先から取りに行く（`/prompt-image/<id>`。WebSocket のフレームには原寸を載せない）。
//   棚は直近の数枚しか持たないので、取れなかったら（404）コピーを拡大の面に出し、原寸はもう手放したと1行添える（ブラウザは棚の中身を知らないので、取りに行ってから決める）。
//   続きから復元した依頼はコピーを持たないので、格納先の原寸からコピーを作り直して描く
//
// 1枚も無いときは何も描かないので、常設の枠にならない。

import { clsx } from "clsx"
import { FileText, Search, X } from "lucide-react"
import { useState, type ReactElement } from "react"

import { MAX_PROMPT_ATTACHMENTS } from "../../../../../../shared/session-driver/prompt-attachment.ts"
import {
  recordedPromptDocument,
  type PromptDocument,
  type RecordedPromptDocument,
} from "../../../../../../shared/session-driver/prompt-document.ts"
import {
  type PromptImage,
  promptImagePath,
  type RecordedPromptImage,
} from "../../../../../../shared/session-driver/prompt-image.ts"
import { withOccurrenceKeys } from "../../../../../domain/occurrence-key.ts"
import { sessionTokenUrl } from "../../../../../domain/session-token-url.ts"
import { markBidiControls } from "../../../../../utils/bidi-control.ts"
import { Button } from "../../../../ui/button/button.tsx"
import { ImageZoom, type ImageZoomFallback } from "../../../../ui/image-zoom/image-zoom.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { promptDocumentCaption } from "../../domain/prompt-document-caption.ts"
import { useRemadeThumbnail } from "./hooks/use-remade-thumbnail.ts"
import styles from "./prompt-image.module.css"

/** 札にもコピーにも同じ alt を付ける（中身は読めないので、そこに何があるかだけを伝える）。 */
const IMAGE_ALT = "添えた画像"

const ZOOM_LABEL = "この画像を拡大"
const REMOVE_LABEL = "この画像を外す"

/** コピーを押したが棚に原寸が残っていなかったときの1行（コピーを代わりに出している理由）。 */
const RELEASED_NOTE = "原寸はもう手放したので、コピーを拡大しています"

/**
 * 代わりを出さない。
 * 札の原寸はブラウザのメモリにあって読めないことが起きず、復元したコピーには代わりに出せるコピーが記録に無い。
 */
const NO_FALLBACK = { kind: "none" } as const satisfies ImageZoomFallback

type PromptAttachmentChipsProps = {
  readonly images: readonly PromptImage[]
  readonly documents: readonly PromptDocument[]
  readonly onRemoveImage: (index: number) => void
  readonly onRemoveDocument: (index: number) => void
}

/** 送る前の札（`<textarea>` の上に並ぶ）。画像（押すと拡大）→ 文書の順に、外す `×` つきで並べ、末尾に添えた件数と上限を出す。 */
export function PromptAttachmentChips(props: PromptAttachmentChipsProps): ReactElement | undefined {
  const [zoomedIndex, setZoomedIndex] = useState<number | undefined>(undefined)

  if (props.images.length + props.documents.length === 0) {
    return undefined
  }

  const zoomedImage = zoomedIndex === undefined ? undefined : props.images[zoomedIndex]

  return (
    <div className={styles["prompt-image-tray"]}>
      <ul className={clsx(styles["prompt-images"], styles["prompt-images-pending"])}>
        {withOccurrenceKeys(props.images, (image) => image.thumbnail).map(
          ({ key, item: image, index }) => (
            <li className={styles["prompt-image-chip"]} key={key}>
              {/* ボタンの中にボタンを入れないので、絵を押すボタンと外す `×` は兄弟にして、`×` を絵の右上に重ねる（CSS 側）。 */}
              <Button
                variant="ghost"
                size="label"
                pressed="none"
                disabled={false}
                ariaLabel={ZOOM_LABEL}
                disclosure={{ kind: "none" }}
                className={styles["prompt-image-zoom"]}
                onClick={() => setZoomedIndex(index)}
              >
                <img className={styles["prompt-image"]} src={image.thumbnail} alt={IMAGE_ALT} />
                <Search className={styles["prompt-image-zoom-icon"]} size={16} />
              </Button>
              <Button
                variant="secondary"
                size="secondary"
                pressed="none"
                disabled={false}
                ariaLabel={REMOVE_LABEL}
                disclosure={{ kind: "none" }}
                className={styles["prompt-image-remove"]}
                onClick={() => {
                  props.onRemoveImage(index)
                }}
              >
                <X size={12} strokeWidth={2.5} aria-hidden="true" />
              </Button>
            </li>
          ),
        )}
        <PendingDocumentItems documents={props.documents} onRemove={props.onRemoveDocument} />
      </ul>
      <Text
        element="span"
        size="secondary"
        tone="ink-quiet"
        weight="normal"
        className={styles["prompt-image-count"]}
      >
        {`${props.images.length + props.documents.length} / ${MAX_PROMPT_ATTACHMENTS} 件`}
      </Text>
      {zoomedImage !== undefined && (
        <ImageZoom
          src={zoomedImage.full}
          alt={IMAGE_ALT}
          size="original"
          fallback={NO_FALLBACK}
          onClose={() => setZoomedIndex(undefined)}
        />
      )}
    </div>
  )
}

type PromptImageThumbnailsProps = {
  /** コピーと、格納先の原寸を指す id の組の並び（記録に残っているのはこれだけ）。 */
  readonly images: readonly RecordedPromptImage[]
}

/**
 * 送ったあとのコピー（依頼の見出しの下・雑談の吹き出しの中）。
 * 押すと格納先の原寸を拡大の面で開き、格納先に残っていなければコピーを代わりに出す。
 */
export function PromptImageThumbnails(props: PromptImageThumbnailsProps): ReactElement | undefined {
  // 開いているコピーが何枚目か。id では持たない。
  // 「開いていない」の undefined が、形の崩れた記録の id（undefined）と一致して、閉じられない面が開くため。
  const [zoomedIndex, setZoomedIndex] = useState<number | undefined>(undefined)

  if (props.images.length === 0) {
    return undefined
  }

  const zoomedImage = zoomedIndex === undefined ? undefined : props.images[zoomedIndex]

  return (
    <>
      <ul className={styles["prompt-images"]}>
        {props.images.map((image, index) => {
          const onZoom = (): void => setZoomedIndex(index)
          return image.kind === "sent" ? (
            <ThumbnailItem key={image.id} src={image.thumbnail} onZoom={onZoom} />
          ) : (
            <RestoredThumbnailItem key={image.id} id={image.id} onZoom={onZoom} />
          )
        })}
      </ul>
      {zoomedImage !== undefined && (
        <ImageZoom
          key={zoomedImage.id}
          src={shelvedImageUrl(zoomedImage.id)}
          alt={IMAGE_ALT}
          size="original"
          fallback={
            zoomedImage.kind === "sent"
              ? { kind: "substitute", src: zoomedImage.thumbnail, note: RELEASED_NOTE }
              : NO_FALLBACK
          }
          onClose={() => setZoomedIndex(undefined)}
        />
      )}
    </>
  )
}

type PromptDocumentCardsProps = {
  readonly documents: readonly RecordedPromptDocument[]
}

/** 送ったあとの文書の札（依頼の見出しの下・雑談の吹き出しの中）。`×` も押せる要素も持たない。 */
export function PromptDocumentCards(props: PromptDocumentCardsProps): ReactElement {
  return (
    <>
      {props.documents.length > 0 && (
        <ul className={styles["prompt-images"]}>
          {withOccurrenceKeys(props.documents, documentKeyText).map(({ key, item: document }) => (
            <li className={styles["prompt-document-posted"]} key={key}>
              <PromptDocumentCard document={document} />
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

type ThumbnailItemProps = {
  readonly src: string
  readonly onZoom: () => void
}

function ThumbnailItem(props: ThumbnailItemProps): ReactElement {
  return (
    <li className={styles["prompt-image-thumbnail"]}>
      <Button
        variant="ghost"
        size="label"
        pressed="none"
        disabled={false}
        ariaLabel={ZOOM_LABEL}
        disclosure={{ kind: "none" }}
        className={styles["prompt-image-zoom"]}
        onClick={props.onZoom}
      >
        <img
          className={clsx(styles["prompt-image"], styles["prompt-image-posted"])}
          src={props.src}
          alt={IMAGE_ALT}
        />
        <Search className={styles["prompt-image-zoom-icon"]} size={16} />
      </Button>
    </li>
  )
}

/**
 * 続きから復元した依頼のコピー1枚。格納先の原寸からブラウザで作り直し、作れるまでと作れなかったときは何も描かない
 * （格納先から原寸が消えていれば、見せられる絵がどこにも無い）。
 */
function RestoredThumbnailItem(
  props: Omit<ThumbnailItemProps, "src"> & { readonly id: string },
): ReactElement | undefined {
  const thumbnail = useRemadeThumbnail(shelvedImageUrl(props.id))
  if (thumbnail.kind !== "made") {
    return undefined
  }
  return <ThumbnailItem src={thumbnail.src} onZoom={props.onZoom} />
}

type PendingDocumentItemsProps = {
  readonly documents: readonly PromptDocument[]
  readonly onRemove: (index: number) => void
}

/** 送る前の文書の札（画像の札と同じ列に並ぶ）。 */
function PendingDocumentItems(props: PendingDocumentItemsProps): ReactElement {
  return (
    <>
      {withOccurrenceKeys(props.documents, documentKeyText).map(
        ({ key, item: document, index }) => (
          <li className={styles["prompt-document-chip"]} key={key}>
            <PromptDocumentCard document={recordedPromptDocument(document)} />
            <Button
              variant="secondary"
              size="secondary"
              pressed="none"
              disabled={false}
              ariaLabel={`${markBidiControls(document.name)} を外す`}
              disclosure={{ kind: "none" }}
              className={styles["prompt-image-remove"]}
              onClick={() => {
                props.onRemove(index)
              }}
            >
              <X size={12} strokeWidth={2.5} aria-hidden="true" />
            </Button>
          </li>
        ),
      )}
    </>
  )
}

function documentKeyText(document: { readonly format: string; readonly name: string }): string {
  return `${document.format}:${document.name}`
}

function PromptDocumentCard(props: { readonly document: RecordedPromptDocument }): ReactElement {
  const name = markBidiControls(props.document.name)
  return (
    <div className={styles["prompt-document-card"]} title={name}>
      <FileText
        size={20}
        strokeWidth={1.8}
        aria-hidden="true"
        className={styles["prompt-document-icon"]}
      />
      <span className={styles["prompt-document-text"]}>
        <Text
          element="span"
          size="secondary"
          tone="ink"
          weight="normal"
          className={styles["prompt-document-name"]}
        >
          {name}
        </Text>
        <Text element="span" size="secondary" tone="ink-quiet" weight="normal" className="">
          {promptDocumentCaption(props.document)}
        </Text>
      </span>
    </div>
  )
}

/** 格納先の原寸を取りに行く URL。起動トークンはこのページの URL から引き継ぐ。 */
function shelvedImageUrl(id: string): string {
  return sessionTokenUrl(promptImagePath(id), window.location.href)
}
