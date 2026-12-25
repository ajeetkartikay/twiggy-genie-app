"use client";
import { useEffect, useRef } from "react";

/** A panel that slides over the page. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []); // the browser traps focus and handles Escape
  return (
    <dialog ref={dialog} className="sheet" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current.close()} aria-label={title}>
      <div className="sheet-body">
        <header><h2>{title}</h2><button className="link" onClick={() => dialog.current?.close()}>Close</button></header>
        {children}
      </div>
    </dialog>
  );
}
