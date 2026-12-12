export function isTextComposition(event: KeyboardEvent) {
  // Some IMEs flag their commit key with key code 229 instead of isComposing.
  return event.isComposing || event.keyCode === 229;
}
