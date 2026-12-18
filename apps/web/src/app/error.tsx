"use client";
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" style={{ maxWidth: 560, margin: "15vh auto", padding: 24 }}>
      <h1 className="h2">Something went wrong</h1>
      <p className="muted" style={{ marginTop: 8 }}>The page failed to render. Nothing was changed.{error.digest ? <> Reference <span className="mono">{error.digest}</span>.</> : null}</p>
      <button type="button" className="pbtn noarrow" style={{ marginTop: 16 }} onClick={reset}>Try again</button>
    </main>
  );
}
