export function uppercaseEnglishLetters(value) {
  return String(value ?? '').replace(/[a-z]/g, (letter) => letter.toUpperCase());
}
