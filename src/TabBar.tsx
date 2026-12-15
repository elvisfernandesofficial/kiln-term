import { useState } from "react";
import type { Action, Tab } from "./state";
import { EditableText } from "./EditableText";

interface Props {
  tabs: Tab[];
  activeId: string;
  dispatch: (a: Action) => void;
}

export function TabBar({ tabs, activeId, dispatch }: Props) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);

  return (
    <div className="tabbar">
      {tabs.map((t, i) => (
        <div
          key={t.id}
          className={`tab${t.id === activeId ? " active" : ""}`}
          draggable={renaming !== t.id}
          onDragStart={() => setDragFrom(i)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => {
            if (dragFrom !== null) dispatch({ type: "tab/reorder", from: dragFrom, to: i });
            setDragFrom(null);
          }}
          onClick={() => dispatch({ type: "tab/select", id: t.id })}
          onDoubleClick={() => setRenaming(t.id)}
          onAuxClick={(e) => e.button === 1 && dispatch({ type: "tab/close", id: t.id })}
        >
          <EditableText
            value={t.title}
            editing={renaming === t.id}
            onCommit={(title) => {
              dispatch({ type: "tab/rename", id: t.id, title });
              setRenaming(null);
            }}
            onCancel={() => setRenaming(null)}
          />
          <button
            className="tab-close"
            title="Close tab"
            onClick={(e) => { e.stopPropagation(); dispatch({ type: "tab/close", id: t.id }); }}
          >
            ×
          </button>
        </div>
      ))}
      <button className="tab-add" title="New tab (Ctrl+Shift+T)" onClick={() => dispatch({ type: "tab/add" })}>
        +
      </button>
    </div>
  );
}
