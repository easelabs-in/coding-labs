import { Play, Terminal, Square, CornerDownLeft } from "lucide-react";
import { useRef, useState, useEffect } from "react";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";

export function Practice({ code, sample }: { code: string; sample: string }) {
  const active = useRef<{ worker: Worker; buffer: SharedArrayBuffer } | null>(
    null,
  );
  const [status, setStatus] = useState<"idle" | "running" | "waiting">("idle");
  const [output, setOutput] = useState("");
  useEffect(() => () => active.current?.worker.terminate(), []);
  function stop(text: string) {
    active.current?.worker.terminate();
    active.current = null;
    setStatus("idle");
    setOutput(text);
  }
  function run(input: string | null) {
    if (!crossOriginIsolated)
      return stop("Open the local college address in a supported browser.");
    const worker = new Worker("/practice.js", { type: "module" });
    const buffer = new SharedArrayBuffer(4100);
    active.current = { worker, buffer };
    setStatus("running");
    setOutput("");
    worker.onerror = () => stop("Python could not start.");
    worker.onmessage = ({ data }) => {
      if (!data.waiting) return stop(String(data.output));
      setOutput(String(data.output));
      setStatus("waiting");
    };
    worker.postMessage({ code, buffer, sample: input });
  }
  return (
    <>
      <div className="actions">
        {status === "idle" ? (
          <>
            <Button onClick={() => run(sample)}>
              <Play aria-hidden="true" />
              Run sample
            </Button>
            <Button onClick={() => run(null)}>
              <Terminal aria-hidden="true" />
              Run with input
            </Button>
          </>
        ) : (
          <Button onClick={() => stop("Stopped.")}>
            <Square aria-hidden="true" />
            Stop
          </Button>
        )}
      </div>
      <pre aria-label="Output" aria-live="polite">
        {output || (status === "running" ? "Running…" : "")}
      </pre>
      {status === "waiting" && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const buffer = active.current!.buffer;
            const line = String(new FormData(event.currentTarget).get("line"));
            const bytes = new TextEncoder().encode(line);
            new Uint8Array(buffer, 4).set(bytes);
            const signal = new Int32Array(buffer, 0, 1);
            setStatus("running");
            Atomics.store(signal, 0, bytes.length + 1);
            Atomics.notify(signal, 0);
          }}
        >
          <label>
            Program input
            <Input autoFocus name="line" maxLength={1000} />
          </label>
          <Button type="submit">
            <CornerDownLeft aria-hidden="true" />
            Send input
          </Button>
        </form>
      )}
    </>
  );
}
