import Link from "next/link";
export default function NotFound() {
  return <main id="main" style={{ maxWidth: 560, margin: "15vh auto", padding: 24 }}><h1 className="h2">Not found</h1><p className="muted" style={{ marginTop: 8 }}>That page or record does not exist.</p><p style={{ marginTop: 16 }}><Link className="sbtn" href="/projects">Back to projects</Link></p></main>;
}
