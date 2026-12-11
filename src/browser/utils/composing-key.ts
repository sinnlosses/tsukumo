/**
 * IME の変換中に届いたキーか。
 * Safari は変換確定の Enter を compositionend のあとに `isComposing=false`・`keyCode=229` で送るので、`isComposing` だけでは確定の Enter を見分けられない。
 */
export function isComposingKey(event: {
  readonly isComposing: boolean
  readonly keyCode: number
}): boolean {
  return event.isComposing || event.keyCode === 229
}
