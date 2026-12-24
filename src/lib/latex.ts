const COMMANDS =
  "frac|dfrac|tfrac|text|mathrm|mathbf|times|div|cdot|sqrt|pm|mp|leq?|geq?|neq?|approx|equiv|implies|iff|Rightarrow|rightarrow|to|quad|qquad|left|right|begin|end|sum|prod|int|lim|sin|cos|tan|cot|sec|csc|log|ln|pi|theta|alpha|beta|gamma|delta|Delta|epsilon|lambda|mu|omega|Omega|rho|sigma|phi|infty|angle|circ|degree|triangle|parallel|perp|therefore|because|vec|hat|bar|overline|underline|boxed";
const DOUBLED = new RegExp(`(?<!\\\\)\\\\\\\\(?=(?:${COMMANDS})(?![a-zA-Z])|%)`, "g");
const SINGLE_COMMAND = /(?<!\\)\\[a-zA-Z]/;

/**
 * Repairs slips that would show a formula as an error: commands written with two backslashes ("\\\\frac"), and a bare
 * percent sign, which LaTeX reads as "ignore the rest of the line".
 */
export function cleanLatex(latex: string): string {
  const doubled = latex.search(DOUBLED) >= 0;
  // Doubled throughout: line breaks and spaces are doubled too, so halve everything.
  const single = doubled && !SINGLE_COMMAND.test(latex) ? latex.replace(/\\\\/g, "\\") : latex.replace(DOUBLED, "\\");
  return single.replace(/(?<!\\)%/g, "\\%");
}

/**
 * Prepares chat text for the maths renderer: \[ \] and \( \) become dollar signs, and a display equation gets its own
 * lines, because "$$a^2$$" inside a paragraph is otherwise shown inline. Code is left exactly as written.
 */
export function normaliseMaths(text: string): string {
  return text
    .split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/)
    .map((part, i) =>
      i % 2
        ? part
        : part
            .replace(/\\\[([\s\S]+?)\\\]/g, (_m, body: string) => `$$${body}$$`)
            .replace(/\\\((.+?)\\\)/g, (_m, body: string) => `$${body}$`)
            .replace(/\$\$([^$]+?)\$\$|\$([^$\n]+?)\$/g, (_m, display: string | undefined, inline: string) =>
              display === undefined ? `$${cleanLatex(inline)}$` : `\n\n$$\n${cleanLatex(display.trim())}\n$$\n\n`,
            ),
    )
    .join("");
}
