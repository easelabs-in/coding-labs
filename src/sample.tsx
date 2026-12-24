// How sample input, expected output and a student's output look side by side.
import "./sample.css";

const ROWS = 1000;
// A final line break ends the last line. It does not start an empty one.
const toLines = (text: string) => text.replace(/\n$/, "").split("\n");
const withoutSpaces = (line = "") => line.replace(/\s+/g, "");

export function TestExample({
  input,
  expected = "",
}: {
  input: string;
  expected?: string;
}) {
  return (
    <div className="example">
      <div>
        <small>Input</small>
        <samp>{input || "No input"}</samp>
      </div>
      <div>
        <small>Expected output</small>
        <samp>{expected.replace(/\n$/, "")}</samp>
      </div>
    </div>
  );
}

// Grading compares every character, so the message names differences that
// cannot be seen, such as spaces and a missing line break.
export function compare(expected: string, output: string) {
  const want = toLines(expected);
  const got = toLines(output);
  const wrong: number[] = [];
  for (let i = 0; i < Math.max(want.length, got.length); i++)
    if (want[i] !== got[i]) wrong.push(i);
  if (output === expected) return { want, got, wrong, message: "It matches." };
  if (output === "")
    return { want, got, wrong, message: "Your program printed nothing." };
  if (wrong.length === 0)
    return {
      want,
      got,
      wrong,
      message: expected.endsWith("\n")
        ? "Looks right, but add a new line at the end."
        : "Looks right, but remove the new line at the end.",
    };
  const shown = wrong.slice(0, 3).map((i) => i + 1);
  const more = wrong.length - shown.length;
  const where =
    (wrong.length === 1 ? "line " : "lines ") +
    (more
      ? `${shown.join(", ")} and ${more} more`
      : shown.join(", ").replace(/, (\d+)$/, " and $1"));
  const onlySpaces =
    want.length === got.length &&
    wrong.every((i) => withoutSpaces(want[i]) === withoutSpaces(got[i]));
  return {
    want,
    got,
    wrong,
    message: onlySpaces
      ? `Almost. Check the spaces on ${where}.`
      : `Not quite. Check ${where}.`,
  };
}

export function Comparison({
  expected,
  output,
}: {
  expected: string;
  output: string;
}) {
  const { want, got, wrong, message } = compare(expected, output);
  const marked = new Set(wrong);
  const rows = Math.min(ROWS, Math.max(want.length, got.length));
  const render = (lines: string[]) =>
    Array.from({ length: rows }, (_, i) => (
      <span key={i} className={marked.has(i) ? "wrong" : undefined}>
        {lines[i] || " "}
      </span>
    ));
  return (
    <>
      <div className="comparison" tabIndex={0} aria-label="Compare outputs">
        <div>
          <small>Expected output</small>
          <samp>{render(want)}</samp>
        </div>
        <div>
          <small>Your output</small>
          <pre aria-label="Output">{render(got)}</pre>
        </div>
      </div>
      <p className="comparison-message" role="status">
        {message}
      </p>
    </>
  );
}
