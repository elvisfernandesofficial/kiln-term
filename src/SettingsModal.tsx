import { useCallback, useEffect, useRef, useState } from "react";
import type { Settings } from "./settings";
import { ShortcutsEditor } from "./ShortcutsEditor";
import { themes } from "./themes";
import type { ShellInfo } from "./shells";

interface Props {
  settings: Settings;
  shells: ShellInfo[];
  onChange: (patch: Partial<Settings>) => void;
  onCheckUpdates: () => void;
  onManageSsh: () => void;
  initialTab?: "general" | "shortcuts";
  onClose: () => void;
}

export function SettingsModal({ settings, shells, onChange, onCheckUpdates, onManageSsh, initialTab = "general", onClose }: Props) {
  const [tab, setTab] = useState<"general" | "shortcuts">(initialTab);
  const recording = useRef(false);
  const onRecording = useCallback((on: boolean) => { recording.current = on; }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !recording.current) onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className={`modal${tab === "shortcuts" ? " wide" : ""}`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Settings</h2>
          <button onClick={onClose}>×</button>
        </div>
        <div className="modal-tabs" role="tablist">
          <button role="tab" aria-selected={tab === "general"} className={tab === "general" ? "active" : ""} onClick={() => setTab("general")}>General</button>
          <button role="tab" aria-selected={tab === "shortcuts"} className={tab === "shortcuts" ? "active" : ""} onClick={() => setTab("shortcuts")}>Keyboard shortcuts</button>
        </div>
        <div className="modal-body">
          {tab === "shortcuts" && <ShortcutsEditor settings={settings} onChange={(keybindings) => onChange({ keybindings })} onRecording={onRecording} />}
          {tab === "general" && (<>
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
          </>)}
        </div>
      </div>
    </div>
  );
}
