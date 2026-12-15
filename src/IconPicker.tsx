import { useEffect, useState } from "react";
import { EMOJI, ICONS, ICON_IDS, Icon, sanitizeIcon } from "./icons";

interface Props {
  title: string;
  current?: string;
  onPick: (icon?: string) => void;
  onClose: () => void;
}

/** Dialog for choosing a built-in icon or an emoji. Picking applies it and closes. */
export function IconPicker({ title, current, onPick, onClose }: Props) {
  const [text, setText] = useState("");
  const parsed = sanitizeIcon(text);
  const pick = (i?: string) => { onPick(i); onClose(); };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onClose]);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal icon-picker" role="dialog" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="modal-body">
          <h3>Icons</h3>
          <div className="icon-grid">
            {ICON_IDS.map((id) => (
              <button key={id} className={`icon-cell${current === id ? " on" : ""}`} title={ICONS[id].name} aria-label={ICONS[id].name} onClick={() => pick(id)}>
                <Icon id={id} size={18} />
              </button>
            ))}
          </div>
          <h3>Emoji</h3>
          <div className="icon-grid">
            {EMOJI.map((e) => (
              <button key={e} className={`icon-cell${current === e ? " on" : ""}`} aria-label={e} onClick={() => pick(e)}>
                <Icon id={e} size={18} />
              </button>
            ))}
          </div>
          <form className="icon-custom" onSubmit={(e) => { e.preventDefault(); if (parsed) pick(parsed); }}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Or type / paste any emoji" aria-label="Custom emoji" />
            <button type="submit" disabled={!parsed}>Use</button>
          </form>
          <div className="icon-actions">
            <button className="link" disabled={!current} onClick={() => pick(undefined)}>Remove icon</button>
          </div>
        </div>
      </div>
    </div>
  );
}
