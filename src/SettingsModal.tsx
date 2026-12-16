import { useEffect, useState } from "react";
import { ACTIONS, bindingFor, comboFromEvent, displayCombo, type Settings } from "./settings";
import { themes } from "./themes";
import type { ShellInfo } from "./shells";

interface Props {
  settings: Settings;
  shells: ShellInfo[];
  onChange: (patch: Partial<Settings>) => void;
  onCheckUpdates: () => void;
  onManageSsh: () => void;
  onClose: () => void;
}

export function SettingsModal({ settings, shells, onChange, onCheckUpdates, onManageSsh, onClose }: Props) {
  const [recording, setRecording] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (recording) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Escape") return setRecording(null);
        const combo = comboFromEvent(e);
        if (!combo) return;
        onChange({ keybindings: { ...settings.keybindings, [recording]: combo } });
        setRecording(null);
      } else if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recording, settings.keybindings, onChange, onClose]);

  const reset = (id: string) => {
    const next = { ...settings.keybindings };
    delete next[id];
    onChange({ keybindings: next });
  };

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Settings</h2>
          <button onClick={onClose}>×</button>
        </div>
        <div className="modal-body">
          <label className="row">
            <span>Theme</span>
            <select value={settings.themeId} onChange={(e) => onChange({ themeId: e.target.value })}>
              {themes.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
          {shells.length > 0 && (
            <label className="row">
              <span>Default shell</span>
              <select value={settings.defaultShell ?? ""} onChange={(e) => onChange({ defaultShell: e.target.value || undefined })}>
                <option value="">System default</option>
                {settings.defaultShell && !shells.some((s) => s.id === settings.defaultShell) && (
                  <option value={settings.defaultShell}>{settings.defaultShell} (not found)</option>
                )}
                {shells.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </label>
          )}
          <label className="row">
            <span>Run startup commands when Kiln restores terminals</span>
            <input
              type="checkbox"
              checked={settings.startupOnRestore}
              onChange={(e) => onChange({ startupOnRestore: e.target.checked })}
            />
          </label>
          <label className="row">
            <span>Check for updates automatically</span>
            <input type="checkbox" checked={settings.autoUpdate} onChange={(e) => onChange({ autoUpdate: e.target.checked })} />
          </label>
          <div className="row">
            <span>Updates</span>
            <button className="btn" onClick={onCheckUpdates}>Check now</button>
          </div>
          <div className="row">
            <span>SSH profiles ({settings.sshProfiles.length})</span>
            <button className="btn" onClick={onManageSsh}>Manage…</button>
          </div>
          <label className="row">
            <span>Line-art strength</span>
            <input
              type="range"
              min={0.05}
              max={0.6}
              step={0.05}
              value={settings.artOpacity}
              onChange={(e) => onChange({ artOpacity: Number(e.target.value) })}
            />
          </label>
          <label className="row">
            <span>Font size</span>
            <input
              type="number"
              min={8}
              max={32}
              value={settings.fontSize}
              onChange={(e) => onChange({ fontSize: Number(e.target.value) })}
            />
          </label>
          <h3>Keybindings</h3>
          <p className="muted">Click a shortcut, then press the new keys. Esc cancels.</p>
          {ACTIONS.map((a) => (
            <div className="row" key={a.id}>
              <span>{a.title}</span>
              <span className="key-cell">
                <button className={`key${recording === a.id ? " recording" : ""}`} onClick={() => setRecording(a.id)}>
                  {recording === a.id ? "Press keys…" : displayCombo(bindingFor(settings, a.id))}
                </button>
                <button className="link" title="Reset to default" onClick={() => reset(a.id)}>reset</button>
                <button className="link" title="Unbind" onClick={() => onChange({ keybindings: { ...settings.keybindings, [a.id]: "" } })}>
                  clear
                </button>
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
