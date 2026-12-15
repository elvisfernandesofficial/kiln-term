import { useEffect, useRef, useState } from "react";

interface Props {
  value: string;
  editing: boolean;
  onCommit: (value: string) => void;
  onCancel: () => void;
}

/** Inline text input used for renaming workspaces and tabs. */
export function EditableText({ value, editing, onCommit, onCancel }: Props) {
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      setDraft(value);
      requestAnimationFrame(() => ref.current?.select());
    }
  }, [editing, value]);

  if (!editing) return <span className="label">{value}</span>;
  return (
    <input
      ref={ref}
      className="rename-input"
      value={draft}
      autoFocus
      onChange={(e) => setDraft(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onBlur={() => onCommit(draft)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") onCommit(draft);
        else if (e.key === "Escape") onCancel();
      }}
    />
  );
}
