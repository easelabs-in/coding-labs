import { loadPyodide } from "/python/pyodide.mjs";

onmessage = async ({ data: { code, buffer, sample } }) => {
  try {
    const python = await loadPyodide({ indexURL: "/python/" });
    const signal = new Int32Array(buffer, 0, 1);
    const bytes = new Uint8Array(buffer, 4);
    let output = "";
    const decoder = new TextDecoder();
    function write(chunk) {
      if (output.length > 16000) throw Error("Output limit exceeded");
      output += decoder.decode(chunk, { stream: true });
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
    python.runPython(code);
    postMessage({ output: output.slice(0, 16000) });
  } catch (error) {
    postMessage({ output: String(error).slice(-2000) });
  }
};
