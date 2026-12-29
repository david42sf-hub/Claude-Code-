/** Quita caracteres de control que un PDF o un Word no admiten; el texto visible no cambia. */
export const printable = (text: string) =>
  text.toWellFormed().replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ufffe\uffff]/g, '').trimEnd()
