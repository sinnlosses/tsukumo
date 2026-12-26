/** 頼む口の語。名前が無いパックでは入力欄の薄い字と同じく、名前を使わずに操作だけを言う。 */
export function askLabel(characterName?: string): string {
  return characterName === undefined ? "頼む" : `${characterName}に頼む`
}
