"use client";
import { Dialog } from "radix-ui";
import type { ReactNode } from "react";
import { Icon } from "./icons";

export function Modal({ open, onOpenChange, title, description, children }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: ReactNode }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 50 }} />
        <Dialog.Content className="card" style={{ position: "fixed", zIndex: 51, top: "50%", left: "50%", transform: "translate(-50%,-50%)", width: "min(560px, calc(100vw - 32px))", maxHeight: "calc(100vh - 32px)", overflow: "auto", border: "1px solid var(--line2)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
            <Dialog.Title className="h3">{title}</Dialog.Title>
            <Dialog.Close className="icon-btn" aria-label="Close"><Icon.X /></Dialog.Close>
          </div>
          <Dialog.Description className="muted" style={{ marginTop: 6, fontSize: 14 }}>{description ?? "\u00a0"}</Dialog.Description>
          <div style={{ marginTop: 16 }}>{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
