import {
  PROMPT_DOCUMENT_FORMAT_LABEL,
  type RecordedPromptDocument,
} from "../../../../../shared/session-driver/prompt-document.ts"

const KIB = 1024
const MIB = KIB * KIB

/** 文書の札の大きさの行。種類の語と大きさを「・」でつなぐ（例「PDF・1.2 MB」「テキスト・3 KB」）。 */
export function promptDocumentCaption(document: RecordedPromptDocument): string {
  return `${PROMPT_DOCUMENT_FORMAT_LABEL[document.format]}・${formatBytes(document.bytes)}`
}

function formatBytes(bytes: number): string {
  if (bytes < KIB) {
    return `${String(bytes)} B`
  }
  const kib = Math.round(bytes / KIB)
  if (kib < KIB) {
    return `${String(kib)} KB`
  }
  return `${(bytes / MIB).toFixed(1)} MB`
}
