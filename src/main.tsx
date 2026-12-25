import { LogIn, LogOut, Sun, Moon } from "lucide-react";
import * as React from "react";
import { Workspace } from "./lab";
import { DemoHelp } from "./demo-help";
import { createRoot } from "react-dom/client";
import {
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
} from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import acmeMark from "../assets/acme.svg";
import banner from "../assets/dojo.png";
import "./style.css";

const client = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});

async function read(path: string) {
  const response = await fetch(path);
  if (!response.ok) throw new Error("Could not load college");
  return response.json() as Promise<{ name: string; demoLogin?: boolean }>;
}

function College() {
  const [theme, setTheme] = React.useState<"light" | "dark">(() =>
    localStorage.getItem("theme") === "dark" ? "dark" : "light",
  );
  React.useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", theme);
  }, [theme]);
  const college = useQuery({
    queryKey: ["college"],
    queryFn: () => read("/api/college"),
  });
  const session = useQuery({
    queryKey: ["session"],
    queryFn: async () => {
      const response = await fetch("/api/me");
      if (response.status === 401) return null;
      if (!response.ok) throw new Error("Could not load session");
      return response.json() as Promise<{ name: string }>;
    },
  });
  const action = useMutation({
    mutationFn: async (credentials: FormData | null) => {
      const response = await fetch(
        "/api/auth/" + (credentials ? "sign-in/email" : "sign-out"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            credentials ? Object.fromEntries(credentials) : {},
          ),
        },
      );
      if (!response.ok)
        throw new Error(
          response.status === 401
            ? "Check your email and password."
            : "Please try again.",
        );
    },
    onSuccess: () => {
      client.removeQueries({ queryKey: ["lab"] });
      return client.invalidateQueries({ queryKey: ["session"] });
    },
  });
  const isAcme = college.data?.name === "ACME";
  return (
    <main className={session.data ? "app signed" : "app"}>
      <header className="topbar">
        {college.data && (
          <h1 className={isAcme ? "acme" : undefined}>
            {isAcme && <img src={acmeMark} alt="" width="48" height="48" />}
            {college.data.name}
          </h1>
        )}
        <div className="actions">
          <Button
            className="theme-toggle"
            type="button"
            aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
          >
            {theme === "light" ? (
              <Moon aria-hidden="true" />
            ) : (
              <Sun aria-hidden="true" />
            )}
          </Button>
          {session.data && (
            <Button
              disabled={action.isPending}
              onClick={() => action.mutate(null)}
            >
              <LogOut aria-hidden="true" />
              Sign out
            </Button>
          )}
        </div>
      </header>
      {session.data === null && college.data && !isAcme && (
        <img
          className="login-banner"
          src={banner}
          alt="Dojo Labs by EaseLabs"
        />
      )}
      <section className="app-content">
        {college.isLoadingError || session.isLoadingError ? (
          <p role="alert">Could not load your college. Reload to try again.</p>
        ) : college.isPending || session.isPending ? (
          <p>Loading…</p>
        ) : session.data ? (
          <Workspace />
        ) : (
          <div className="auth-card">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                action.mutate(new FormData(event.currentTarget));
              }}
            >
              <label>
                Email
                <Input
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                />
              </label>
              <label>
                Password
                <Input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </label>
              <Button
                type="submit"
                className="primary"
                disabled={action.isPending}
              >
                <LogIn aria-hidden="true" />
                Sign in
              </Button>
            </form>
            {action.error && <p role="alert">{action.error.message}</p>}
          </div>
        )}
      </section>
      {college.data?.demoLogin && <DemoHelp />}
      <footer className="app-footer">
        <span className="brand">
          Dojo Labs{" "}
          <small>
            by{" "}
            <a
              href="https://easelabs.in/?utm_source=dojo&utm_medium=referral"
              target="_blank"
              rel="noopener noreferrer"
            >
              EaseLabs
            </a>
          </small>
        </span>
      </footer>
    </main>
  );
}
const router = createRouter({
  routeTree: createRootRoute({ component: College }),
});
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
