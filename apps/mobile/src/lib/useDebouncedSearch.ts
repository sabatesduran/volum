import { useEffect, useState } from "react";

/** Wait for a pause in typing, but restore the full list as soon as the field is cleared. */
export function useDebouncedSearch(initial = "") {
  const [value, setValue] = useState(initial);
  const [query, setQuery] = useState(initial.trim());
  useEffect(() => {
    if (value.trim() === query) return;
    const timer = window.setTimeout(() => setQuery(value.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [value, query]);
  return {
    value,
    query,
    pending: value.trim() !== query,
    change(next: string) {
      setValue(next);
      if (!next.trim()) setQuery("");
    },
    replace(next: string) {
      setValue(next);
      setQuery(next.trim());
    },
    submit: () => setQuery(value.trim()),
  };
}
