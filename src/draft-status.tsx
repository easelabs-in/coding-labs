import { Lock, Pencil } from "lucide-react";
import { Button } from "@ui-sdk/react/button";
import type { useDraft } from "./drafts";
import "./draft-status.css";

export function DraftStatus({ draft }: { draft: ReturnType<typeof useDraft> }) {
  return (
    <>
      <small className="draft-status" aria-live="polite">
        {draft.status}
      </small>
      {(draft.held || draft.closed) && (
        <div className="readonly-warning draft-banner">
          <Lock aria-hidden="true" />
          <span>
            {draft.closed ? (
              <>
                <strong>Read-only.</strong> This assignment no longer accepts
                changes. Copy any text you want to keep.
              </>
            ) : (
              "You're live on another device. Copy anything you need from here."
            )}
          </span>
          {draft.held && (
            <Button onClick={draft.takeover}>
              <Pencil aria-hidden="true" />
              Code here instead
            </Button>
          )}
        </div>
      )}
    </>
  );
}
