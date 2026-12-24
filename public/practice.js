import { loadPyodide } from "/python/pyodide.mjs";

const LIMIT = 16000;

// Keep the student's line and the error itself. Drop Python's internal lines.
function explain(error) {
  const text = String(error.message).trimEnd();
  const line = [...text.matchAll(/File "<exec>", line (\d+)/g)].at(-1)?.[1];
  const lines = text.split("\n");
  const start = lines.findLastIndex((row) =>
    new RegExp(`^([\\w.]+\\.)?${error.type}(:|$)`).test(row),
  );
  return {
    title: line ? `Error on line ${line}` : "Error",
    detail: lines.slice(start).join("\n").slice(0, 2000),
  };
}

onmessage = async ({ data: { code, buffer, sample } }) => {
  let output = "";
  let done = false;
  function finish(error) {
    if (done) return;
    done = true;
    postMessage({ output: output.slice(0, LIMIT), error });
  }
  let python;
  try {
    python = await loadPyodide({ indexURL: "/python/" });
  } catch {
    return finish({ title: "Python could not start." });
  }
  try {
    const signal = new Int32Array(buffer, 0, 1);
    const bytes = new Uint8Array(buffer, 4);
    const decoder = new TextDecoder();
    function write(chunk) {
      output += decoder.decode(chunk, { stream: true });
      if (output.length > LIMIT) {
        // The page stops this worker, even if the program catches the error.
        finish({
          title: "Your program printed too much, so we stopped it.",
          detail: "Check that your loop ends.",
        });
        throw Error("Output limit exceeded");
      }
      return chunk.length;
    }
    python.setStdout({ write });
    python.setStderr({ write });
    python.setStdin({
      stdin() {
        if (sample !== null) {
          const line = sample;
          sample = undefined;
          return line;
        }
        Atomics.store(signal, 0, 0);
        postMessage({ output, waiting: true });
        Atomics.wait(signal, 0, 0);
        const length = Atomics.load(signal, 0) - 1;
        if (length < 0) return undefined;
        const line = decoder.decode(bytes.slice(0, length));
        output += line + "\n";
        return line;
      },
    });
    try {
      python.runPython(code);
    } finally {
      // Python holds back a last line that has no line break.
      if (!done)
        python.runPython(
          "import sys as s; s.__stdout__.flush(); s.__stderr__.flush()",
          { globals: python.toPy({}) },
        );
    }
    finish();
  } catch (error) {
    finish(error.type === "SystemExit" ? undefined : explain(error));
  }
};
