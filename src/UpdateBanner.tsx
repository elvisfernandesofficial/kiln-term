import type { UpdateStatus } from "./updater";

interface Props {
  status: UpdateStatus;
  onUpdate: () => void;
  onRestart: () => void;
  onLater: () => void;
  onNotes: () => void;
}

/** Slim, non-blocking bar shown above the terminals. Never touches running terminals by itself. */
export function UpdateBanner({ status, onUpdate, onRestart, onLater, onNotes }: Props) {
  const v = status.version;
  return (
    <div className="update-banner" role="status">
      {status.kind === "available" && (
        <>
          <span>Kiln Terminal {v} is available.</span>
          <button className="btn primary" onClick={onUpdate}>Update and restart</button>
          <button className="btn" onClick={onLater}>Later</button>
          <button className="btn" onClick={onNotes}>Release notes</button>
        </>
      )}
      {status.kind === "downloading" && (
        <>
          <span>Downloading Kiln Terminal {v}{status.percent === null ? "…" : ` (${status.percent}%)`}</span>
          <progress max={100} value={status.percent ?? undefined} />
        </>
      )}
      {status.kind === "ready" && (
        <>
          <span>Kiln Terminal {v} is ready to install.</span>
          <button className="btn primary" onClick={onRestart}>Restart now</button>
          <button className="btn" onClick={onLater}>Later</button>
        </>
      )}
      {status.kind === "error" && (
        <>
          <span>Could not download the update. Kiln will try again later.</span>
          <button className="btn" onClick={onLater}>Dismiss</button>
        </>
      )}
    </div>
  );
}
