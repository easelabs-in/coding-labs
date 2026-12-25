import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import {
  localCopy,
  recoveredCopies,
  storeRecovered,
  type DraftScope,
} from "./drafts";

// Shows text that stayed on this device so the student can copy it.
export function DraftRecovery({
  scope,
  shown,
  includeLocal,
}: {
  scope: DraftScope;
  shown: string;
  includeLocal?: boolean;
}) {
  const [, setVersion] = useState(0);
  const kept = recoveredCopies(scope);
  const local = includeLocal ? localCopy(scope) : null;
  const texts = [...new Set(local === null ? kept : [...kept, local])].filter(
    (text) => text !== shown,
  );
  return texts.map((text) => (
    <div className="draft-copy" key={text}>
      <label>
        Text kept on this device
        <textarea readOnly spellCheck={false} value={text} rows={6} />
      </label>
      {kept.includes(text) && (
        <Button
          onClick={() => {
            storeRecovered(
              scope,
              kept.filter((other) => other !== text),
            );
            setVersion((v) => v + 1);
          }}
        >
          Remove this copy
        </Button>
      )}
    </div>
  ));
}
