import { useMemo, useState } from "react";
import { diffLines, isQuick, jsonLines, jsonValueText, looksLikeJson, previousCard, type Card } from "./api";

/** The path part of an address, for the card header. */
const shortUrl = (u: string) => u.replace(/^https?:\/\/[^/]+/i, "") || "/";

const MAX_LINES = 1500;

function Json({ text, onPick }: { text: string; onPick: (key: string | undefined, value: string) => void }) {
  const lines = useMemo(() => jsonLines(text), [text]);
  return (
    <>
      {lines.slice(0, MAX_LINES).map((l, i) => (
        <div key={i}>
          {l.indent}
          {l.key !== undefined ? <span className="api-k">"{l.key}"</span> : null}
          {l.key !== undefined ? ": " : l.head}
          {l.value !== undefined ? (
            <span className={`api-v api-${l.kind}`} title="Click to save as a {{variable}}" onClick={() => onPick(l.key, jsonValueText(l.value!))}>
              {l.value}
            </span>
          ) : null}
          {l.tail}
        </div>
      ))}
      {lines.length > MAX_LINES && <div className="api-dim">… {lines.length - MAX_LINES} more lines (copy as curl and run it in a terminal to see everything)</div>}
    </>
  );
}

function statusClass(c: Card): string {
  if (c.error || c.status === undefined) return "bad";
  return c.status < 300 ? "ok" : c.status < 400 ? "warn" : "bad";
}

const formatSize = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

interface Props {
  card: Card;
  cards: Card[];
  onRun: (c: Card) => void;
  onEdit: (c: Card) => void;
  onPin: (c: Card) => void;
  onRemove: (c: Card) => void;
  onPick: (key: string | undefined, value: string) => void;
  onCurl: (c: Card) => string;
}

export function ResultCard({ card: c, cards, onRun, onEdit, onPin, onRemove, onPick, onCurl }: Props) {
  const [details, setDetails] = useState(false);
  const [diff, setDiff] = useState(false);
  const [copied, setCopied] = useState(false);
  const prev = useMemo(() => previousCard(cards, c), [cards, c]);
  const json = !c.binary && looksLikeJson(c.body);
  const changes = useMemo(() => (diff && prev ? diffLines(prev.body, c.body) : null), [diff, prev, c.body]);
  return (
    <div className={`api-card${c.pinned ? " pinned" : ""}`}>
      <div className="api-card-head">
        <span className={`api-method m-${c.ep.method}`}>{c.ep.method}</span>
        <span className="api-path" title={c.url}>{shortUrl(c.url)}</span>
        <span className={`api-badge ${statusClass(c)}`}>{c.error ? "no answer" : c.status}</span>
        {!c.error && (
          <span className="api-dim">
            {c.ms} ms <span className="api-ember"><i style={{ width: `${Math.min(100, (Math.log10(c.ms + 1) / 3) * 100)}%` }} /></span>
          </span>
        )}
        <span className="api-sp" />
        <span className="api-dim">{c.who ? `${c.who} @ ${c.env}` : c.env}</span>
        <button className="api-x" title="Remove this result" aria-label="Remove this result" onClick={() => onRemove(c)}>×</button>
      </div>
      {c.sent && <pre className="api-pre api-dim">↳ sent {c.sent.length > 400 ? c.sent.slice(0, 400) + "…" : c.sent}</pre>}
      {c.error ? (
        <pre className="api-pre api-err">{c.error}</pre>
      ) : changes ? (
        <pre className="api-pre">
          <div className="api-dim">changes since the previous answer to this request</div>
          {changes.map((d, i) => (
            <div key={i} className={d.kind === "add" ? "api-add" : d.kind === "del" ? "api-del" : undefined}>
              {d.kind === "add" ? "+ " : d.kind === "del" ? "- " : "  "}
              {d.text}
            </div>
          ))}
        </pre>
      ) : c.binary ? (
        <pre className="api-pre api-dim">(binary answer, {formatSize(c.size)}; not shown)</pre>
      ) : c.body === "" ? (
        <pre className="api-pre api-dim">(empty answer)</pre>
      ) : (
        <pre className="api-pre">{json ? <Json text={c.body} onPick={onPick} /> : c.body}</pre>
      )}
      {c.truncated && <div className="api-note">The answer was longer than what is kept, so it is cut here.</div>}
      {c.checks.length > 0 && (
        <div className="api-checks">
          {c.checks.map((k, i) => (
            <span key={i} className={k.ok ? "ok" : "bad"}>{k.ok ? "✓" : "✗"} {k.label}</span>
          ))}
        </div>
      )}
      {details && (
        <div className="api-details">
          <div>{c.ep.method} {c.url}</div>
          {!c.error && <div>→ {c.status} {c.statusText} · {formatSize(c.size)} · {c.ms} ms</div>}
          {c.headers.map(([k, v], i) => (
            <div key={i}><span className="api-k">{k}</span>: {v}</div>
          ))}
        </div>
      )}
      <div className="api-actions">
        <button onClick={() => onRun(c)}>Run again</button>
        <button onClick={() => onEdit(c)}>{isQuick(c.ep) ? "Save as endpoint" : "Edit"}</button>
        {prev && !c.error && !prev.error && <button onClick={() => setDiff(!diff)}>{diff ? "Show answer" : "Diff with previous"}</button>}
        <button
          onClick={() => {
            const text = onCurl(c);
            void navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => undefined);
          }}
        >
          {copied ? "Copied" : "Copy as curl"}
        </button>
        {!c.error && <button onClick={() => setDetails(!details)}>{details ? "Hide details" : "Details"}</button>}
        <button className={c.pinned ? "on" : ""} title="Pinned results are kept with the workspace and never dropped" onClick={() => onPin(c)}>{c.pinned ? "Pinned ★" : "Pin"}</button>
      </div>
    </div>
  );
}
