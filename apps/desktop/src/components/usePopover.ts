import { useCallback, useEffect, useRef, useState } from "react";

export function usePopover(nestedPortal?: string) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const closeOutside = ({ target }: Event) => {
      if (!(target instanceof Element) || rootRef.current?.contains(target)) return;
      if (nestedPortal && target.closest(nestedPortal)) return;
      setOpen(false);
    };
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !(nestedPortal && document.querySelector(nestedPortal))) {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener("mousedown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    window.addEventListener("keydown", closeEscape, true);
    return () => {
      document.removeEventListener("mousedown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      window.removeEventListener("keydown", closeEscape, true);
    };
  }, [open, close, nestedPortal]);

  return { open, setOpen, close, rootRef, triggerRef };
}
