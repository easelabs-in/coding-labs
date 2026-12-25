import { useEffect, useRef, useState } from "react";

// The local copy. `base` is the server revision the text started from, `synced`
// the last text the server confirmed and `sent` a write still awaiting a reply.
type Local = {
  text: string;
  base: number;
  synced: string | null;
  sent: string | null;
  editor: string;
};
type Server = {
  draft: {
    editor: string;
    source: string | null;
    revision: number;
    saved: number | null;
  } | null;
  closed: boolean;
};

export type DraftScope = {
  user: string;
  batch: string;
  id: string;
  deadline: number | null;
};

const keys = ({ user, batch, id, deadline }: DraftScope) => {
  const parts = [user, batch, id, deadline];
  return {
    text: JSON.stringify(["draft", ...parts]),
    sync: JSON.stringify(["draft-sync", ...parts]),
    recovery: JSON.stringify(["draft-recovery", ...parts]),
  };
};

function load<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

export function localCopy(scope: DraftScope) {
  try {
    return localStorage.getItem(keys(scope).text);
  } catch {
    return null;
  }
}

// Text that could not reach the server, kept until the student removes it.
export function recoveredCopies(scope: DraftScope) {
  return load<string[]>(keys(scope).recovery) ?? [];
}

export function storeRecovered(scope: DraftScope, texts: string[]) {
  try {
    localStorage.setItem(keys(scope).recovery, JSON.stringify(texts));
  } catch {
    // The text stays on screen when storage is unavailable.
  }
}

// One id per tab. It survives a refresh, and a new tab takes over the id of a
// closed one. A second or duplicated tab gets its own.
let tab: Promise<string> | undefined;
function editorId() {
  return (tab ??= new Promise((resolve) => {
    const own = sessionStorage.getItem("editor");
    const claim = (id: string, options: LockOptions) => {
      const done = () => {
        sessionStorage.setItem("editor", id);
        localStorage.setItem("editor", id);
        resolve(id);
      };
      if (!navigator.locks) return done();
      const fresh = () => claim(crypto.randomUUID(), {});
      navigator.locks
        .request("editor " + id, options, (lock) => {
          if (!lock) return fresh();
          done();
          return new Promise(() => {});
        })
        .catch(fresh);
    };
    // A refresh releases the old page's lock shortly, so wait briefly for our own.
    if (own) claim(own, { signal: AbortSignal.timeout(1000) });
    else
      claim(localStorage.getItem("editor") ?? crypto.randomUUID(), {
        ifAvailable: true,
      });
  }));
}

export function useDraft(scope: DraftScope, starter: string) {
  const key = keys(scope);
  const [initial] = useState(() => {
    const text = localCopy(scope);
    const record = load<Local>(key.sync);
    return {
      text: text ?? starter,
      // Without a record, a stored draft has never been confirmed by the server.
      base: record?.text === text ? record.base : 0,
      synced: record?.text === text ? record.synced : null,
      sent: record?.text === text ? record.sent : null,
      edited: text !== null,
    };
  });
  const state = useRef({
    ...initial,
    editor: "",
    mine: null as boolean | null,
    closed: false,
    busy: false,
    writing: false,
    stored: initial.edited,
  });
  const [, setVersion] = useState(0);
  const render = () => setVersion((v) => v + 1);
  const timer = useRef<number>(undefined);
  const alive = useRef(true);
  const dirty = () =>
    state.current.edited && state.current.text !== state.current.synced;

  function persist() {
    const s = state.current;
    const record: Local = {
      text: s.text,
      base: s.base,
      synced: s.synced,
      sent: s.sent,
      editor: s.editor,
    };
    try {
      localStorage.setItem(key.text, s.text);
      localStorage.setItem(key.sync, JSON.stringify(record));
      s.stored = true;
    } catch {
      s.stored = false;
    }
  }

  function keep(text: string) {
    const texts = recoveredCopies(scope);
    if (!texts.includes(text)) storeRecovered(scope, [...texts, text]);
  }

  // Apply a server reply. `sent` is the text this request tried to write.
  function receive({ draft, closed }: Server, sent?: string) {
    const s = state.current;
    const mine = draft?.editor === s.editor;
    // Another editor may overwrite the shared local copy, so set ours aside.
    if (((s.mine !== false && !mine) || (closed && !s.closed)) && dirty())
      keep(s.text);
    s.mine = mine;
    s.closed = closed;
    if (!draft) {
      s.synced = null;
      return;
    }
    const { source, revision } = draft;
    if (source === null) {
      s.synced = null;
      s.base = revision;
    } else if (source === s.text) {
      s.synced = source;
      s.base = revision;
      s.edited = true;
    } else if (sent !== undefined && source === sent) {
      s.synced = source;
      s.base = revision;
    } else if (revision === s.base || source === s.sent) {
      // Nothing newer than our own work is on the server.
      s.synced = source;
      s.base = revision;
      if (!s.edited) {
        s.text = source;
        s.edited = true;
      }
    } else if (!dirty()) {
      s.text = s.synced = source;
      s.base = revision;
      s.edited = true;
    } else if (mine && !closed) {
      // Both sides changed. Show the server text and keep ours for copying.
      keep(s.text);
      s.text = s.synced = source;
      s.base = revision;
    } else s.synced = source;
    if (mine && !closed) persist();
  }

  async function sync(takeover = false) {
    const s = state.current;
    window.clearTimeout(timer.current);
    if (s.busy || !s.editor || !navigator.onLine) return;
    if (s.closed && !takeover) return;
    s.busy = true;
    // Only the confirmed holder writes, and only after learning the server state.
    const sent = s.mine && dirty() ? s.text : undefined;
    if (sent !== undefined) {
      s.sent = sent;
      s.writing = true;
      persist();
      render();
    }
    let next: number | null = null;
    try {
      const response = await fetch(
        "/api/draft?id=" + encodeURIComponent(scope.id),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            editor: s.editor,
            takeover,
            source: sent,
            revision: sent === undefined ? undefined : s.base,
          }),
          signal: AbortSignal.timeout(10000),
        },
      );
      if (response.ok || response.status === 409) {
        const first = s.mine === null;
        receive(await response.json(), sent);
        // Push waiting text soon. A rejected write waits for the next turn.
        if (response.ok) next = first || takeover ? 0 : 800;
      }
    } catch {
      // Offline. The local copy stays and the next turn tries again.
    }
    s.busy = s.writing = false;
    if (!alive.current) return;
    render();
    if (next !== null && s.mine && !s.closed && dirty()) schedule(next);
  }

  function schedule(delay: number) {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => latest.current(), delay);
  }
  const latest = useRef(sync);
  latest.current = sync;

  useEffect(() => {
    alive.current = true;
    navigator.serviceWorker?.register("/sw.js").catch(() => {});
    editorId().then((id) => {
      state.current.editor = id;
      latest.current();
    });
    const run = () => latest.current();
    const poll = window.setInterval(run, 15000);
    window.addEventListener("online", run);
    window.addEventListener("offline", render);
    return () => {
      alive.current = false;
      window.clearInterval(poll);
      window.clearTimeout(timer.current);
      window.removeEventListener("online", run);
      window.removeEventListener("offline", render);
    };
  }, []);

  const s = state.current;
  return {
    source: s.text,
    editor: s.editor,
    held: s.mine === false && !s.closed,
    closed: s.closed,
    status: s.writing
      ? "Syncing"
      : // Only a reply received by this page confirms the text.
        s.mine !== null && s.synced === s.text
        ? "Synced"
        : !s.edited
          ? ""
          : s.stored
            ? "Device only"
            : "Draft has not been saved",
    edit(text: string) {
      if (s.mine === false || s.closed) return;
      s.text = text;
      s.edited = true;
      persist();
      render();
      schedule(800);
    },
    takeover() {
      // A request in flight finishes first, so wait for it.
      if (s.busy) window.setTimeout(() => latest.current(true), 200);
      else latest.current(true);
    },
  };
}
