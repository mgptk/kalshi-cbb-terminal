import type { ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";

export function Sheet(props: { onClose: () => void; children: ComponentChildren }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  return (
    <>
      <div class="scrim" onClick={props.onClose} />
      <div class="sheet" role="dialog" aria-modal="true">
        <div class="grabber" />
        {props.children}
      </div>
    </>
  );
}

export function CloseIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}
