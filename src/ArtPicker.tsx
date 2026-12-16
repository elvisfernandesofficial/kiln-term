import { useEffect } from "react";
import { ART, ART_NONE, artCssUrl, type ArtDef } from "./art";
import { getTheme } from "./themes";

interface Props {
  title: string;
  themeId: string;
  /** Currently chosen id (a pane may also have "none"). */
  current?: string;
  /** Terminals can inherit the workspace's background; workspaces cannot. */
  forPane: boolean;
  onPick: (art?: string) => void;
  onClose: () => void;
}

/** Dialog for choosing a line-art background. Picking applies it and closes. */
export function ArtPicker({ title, themeId, current, forPane, onPick, onClose }: Props) {
  const ui = getTheme(themeId).ui;
  const pick = (a?: string) => { onPick(a); onClose(); };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onClose]);

  const group = (g: ArtDef["group"]) => (
    <>
      <h3>{g}</h3>
      <div className="art-grid">
        {ART.filter((a) => a.group === g).map((a) => (
          <button
            key={a.id}
            className={`art-cell${current === a.id ? " on" : ""}`}
            style={{ backgroundImage: artCssUrl(a.id, ui.accent), opacity: 1 }}
            title={a.name}
            aria-label={a.name}
            onClick={() => pick(a.id)}
          >
            <span>{a.name}</span>
          </button>
        ))}
      </div>
    </>
  );

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal art-picker" role="dialog" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="modal-body">
          <div className="art-grid">
            <button className={`art-cell none${!current ? " on" : ""}`} onClick={() => pick(undefined)}>
              {forPane ? "Same as workspace" : "None"}
            </button>
            {forPane && (
              <button className={`art-cell none${current === ART_NONE ? " on" : ""}`} onClick={() => pick(ART_NONE)}>
                No background
              </button>
            )}
          </div>
          {group("Scenes")}
          {group("Patterns")}
          <p className="muted">How strong the lines are: Settings, Line-art strength.</p>
        </div>
      </div>
    </div>
  );
}
