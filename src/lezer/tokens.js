import { ExternalTokenizer } from "@lezer/lr";
import { caseBodyStart } from "./parser.terms.js";

const braceOpen = 123, braceClose = 125, parenOpen = 40, parenClose = 41,
  bracketOpen = 91, bracketClose = 93, quote = 34, backslash = 92,
  slash = 47, newline = 10, dash = 45, greaterThan = 62;

// Characters that continue a case subject after a block, as in
// `case { a - b } |> f {` or `case x > 1 && { y } {`.
const continuesSubject = new Set("{|&=!<>+-*/%.".split("").map((c) => c.charCodeAt(0)));

// After `case` and its subject, a `{` can start the case body or a block
// that is part of the subject. It starts the body if a `->` follows it at
// the top level, or if nothing after the matching `}` continues the subject.
export const caseBody = new ExternalTokenizer((input, stack) => {
  if (input.next != braceOpen || !stack.canShift(caseBodyStart)) return;
  let depth = 0;
  for (let i = 0; ; i++) {
    const next = input.peek(i);
    if (next < 0) break;
    if (next == quote) {
      for (i++; input.peek(i) >= 0 && input.peek(i) != quote; i++) {
        if (input.peek(i) == backslash) i++;
      }
    } else if (next == slash && input.peek(i + 1) == slash) {
      while (input.peek(i) >= 0 && input.peek(i) != newline) i++;
    } else if (next == braceOpen || next == parenOpen || next == bracketOpen) {
      depth++;
    } else if (next == braceClose || next == parenClose || next == bracketClose) {
      depth--;
      if (depth == 0) {
        let after = i + 1;
        while (/\s/.test(String.fromCharCode(input.peek(after)))) after++;
        if (continuesSubject.has(input.peek(after))) return;
        break;
      }
    } else if (depth == 1 && next == dash && input.peek(i + 1) == greaterThan) {
      break;
    }
  }
  input.acceptToken(caseBodyStart, 1);
});
