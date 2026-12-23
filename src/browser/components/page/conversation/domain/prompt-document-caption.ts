import {
  PROMPT_DOCUMENT_FORMAT_LABEL,
  type RecordedPromptDocument,
} from "../../../../../shared/session-driver/prompt-document.ts"
import { formatBytes } from "../../../../utils/format-byte-size.ts"

/** 文書の札の大きさの行。種類の語と大きさを「・」でつなぐ（例「PDF・1.2 MB」「テキスト・3 KB」）。 */
export function promptDocumentCaption(document: RecordedPromptDocument): string {
  return `${PROMPT_DOCUMENT_FORMAT_LABEL[document.format]}・${formatBytes(document.bytes)}`
}
