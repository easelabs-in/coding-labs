import { CircleHelp, X } from "lucide-react";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import "./demo-help.css";

const roles = [
  ["student", "Student: write and submit code"],
  ["faculty", "Faculty: grade and share marks"],
] as const;

export function DemoHelp() {
  const [open, setOpen] = useState(false);
  const signIn = useMutation({
    mutationFn: async (role: string) => {
      const response = await fetch("/api/auth/demo-sign-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      if (!response.ok)
        throw new Error(
          response.status === 429
            ? "Too many tries. Wait a minute."
            : "Please try again.",
        );
    },
    // A full reload, so nothing from the previous role stays on screen.
    onSuccess: () => location.reload(),
  });
  return (
    <div
      className="demo-help"
      onKeyDown={(event) => event.key === "Escape" && setOpen(false)}
    >
      {open && (
        <section id="demo-help" aria-label="Try the demo">
          <h2>Try the demo</h2>
          <p>Pick a role. No password needed.</p>
          {roles.map(([role, label]) => (
            <Button
              key={role}
              disabled={signIn.isPending}
              onClick={() => signIn.mutate(role)}
            >
              {label}
            </Button>
          ))}
          {signIn.error && <p role="alert">{signIn.error.message}</p>}
          <small>
            Shared demo. Others can see your work. It resets every night.
          </small>
        </section>
      )}
      <Button
        className="demo-help-toggle"
        aria-expanded={open}
        aria-controls="demo-help"
        onClick={() => setOpen(!open)}
      >
        {open ? <X aria-hidden="true" /> : <CircleHelp aria-hidden="true" />}
        {open ? "Close" : "Try demo"}
      </Button>
    </div>
  );
}
