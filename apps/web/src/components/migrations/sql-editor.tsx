"use client";
import { useEffect, useRef } from "react";
import { EditorState, Compartment } from "@codemirror/state";
import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { sql, PostgreSQL } from "@codemirror/lang-sql";
import { syntaxHighlighting, HighlightStyle } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { linter, lintGutter, type Diagnostic } from "@codemirror/lint";
import { searchKeymap } from "@codemirror/search";
import { api } from "@/lib/api";

interface ValidateDto {
  valid: boolean;
  error: { message: string; line?: number; column?: number } | null;
  statements: { index: number; kind: string; startLine: number; endLine: number; modelled: boolean }[];
}

const hl = HighlightStyle.define([
  { tag: tags.keyword, color: "#fff", fontWeight: "700" },
  { tag: [tags.string, tags.comment], color: "#9a9aa3" },
  { tag: tags.number, color: "#d4d4d8" },
]);

/** CodeMirror 6 editor. Lint comes from the server's parse-only endpoint: syntax errors, and statements the engine does not model. */
export default function SqlEditor({ value, onChange, readOnly }: { value: string; onChange: (v: string) => void; readOnly?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);

  useEffect(() => {
    if (!host.current) return;
    const ro = new Compartment();
    const lint = linter(
      async (v): Promise<Diagnostic[]> => {
        const text = v.state.doc.toString();
        if (!text.trim()) return [];
        try {
          const { data } = await api<ValidateDto>("/api/sql/validate", { method: "POST", body: { sql: text } });
          const doc = v.state.doc;
          const lineStart = (n: number) => doc.line(Math.min(Math.max(1, n), doc.lines));
          if (!data.valid && data.error) {
            const l = lineStart(data.error.line ?? 1);
            const from = Math.min(l.from + Math.max(0, (data.error.column ?? 1) - 1), l.to);
            return [{ from, to: Math.min(from + 1, doc.length) === from ? l.to : Math.min(from + 1, doc.length), severity: "error", message: data.error.message }];
          }
          return data.statements.filter((s) => !s.modelled).map((s) => ({ from: lineStart(s.startLine).from, to: lineStart(s.endLine).to, severity: "warning" as const, message: `${s.kind} is not analysed by this engine: its effect is unknown and it is never treated as safe.` }));
        } catch {
          return [];
        }
      },
      { delay: 600 },
    );
    const theme = EditorView.theme({
      "&": { backgroundColor: "var(--code)", color: "var(--code-ink, #d4d4d8)", borderRadius: "12px", fontSize: "13px", minHeight: "320px" },
      ".cm-content": { fontFamily: "var(--font-mono)", caretColor: "#fff", padding: "10px 0" },
      ".cm-gutters": { backgroundColor: "transparent", color: "#6b6b74", border: "0" },
      ".cm-activeLine": { backgroundColor: "rgba(255,255,255,.04)" },
      ".cm-activeLineGutter": { backgroundColor: "transparent", color: "#fff" },
      "&.cm-focused": { outline: "2px solid var(--ink)", outlineOffset: "3px" },
      ".cm-scroller": { overflow: "auto", maxHeight: "60vh" },
    }, { dark: true });
    view.current = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [lineNumbers(), history(), drawSelection(), highlightActiveLine(), sql({ dialect: PostgreSQL }), syntaxHighlighting(hl), theme, lint, lintGutter(), EditorView.lineWrapping,
          keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]), ro.of(EditorState.readOnly.of(Boolean(readOnly))),
          EditorView.contentAttributes.of({ "aria-label": "Migration SQL" }),
          EditorView.updateListener.of((u) => { if (u.docChanged) onChangeRef.current(u.state.doc.toString()); })],
      }),
    });
    return () => view.current?.destroy();
    // The editor is created once; external value changes are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
  }, [value]);

  return <div ref={host} data-testid="sql-editor" />;
}
