/** Pure, so the validation schemas can use it without pulling in Node modules. */
const TOKEN = '[A-Za-z0-9!#$&^_.+-]+';
const MEDIA_TYPE = new RegExp(
  `^${TOKEN}/${TOKEN}(?:[ \\t]*;[ \\t]*${TOKEN}=(?:${TOKEN}|"[^"\\r\\n]*"))*$`,
);

export function isValidMimeType(value: string): boolean {
  return MEDIA_TYPE.test(value);
}
