import { useState } from "react";
import { MAX_SNOOZE_DAYS, startOfPickedDay, tomorrow } from "./snooze";

// "Hide until Tomorrow, or [day]": the choices shown after clicking 💤 on an assignment or email.

export const snoozeDayFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });

function dayInputValue(time: number): string {
  const date = new Date(time);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export default function SnoozeChoices({ now, onSnooze, onCancel }: { now: Date; onSnooze: (until: number) => void; onCancel: () => void }) {
  const [day, setDay] = useState("");
  const [error, setError] = useState("");
  const latest = new Date(now.getFullYear(), now.getMonth(), now.getDate() + MAX_SNOOZE_DAYS).getTime();

  function snoozeToPickedDay() {
    const until = startOfPickedDay(day, now);
    if (until === null) {
      setError(`Pick a day from tomorrow up to ${MAX_SNOOZE_DAYS} days out.`);
      return;
    }
    onSnooze(until);
  }

  return (
    <div className="snooze-choices">
      <span>Hide until</span>
      <button type="button" className="small" onClick={() => onSnooze(tomorrow(now))}>
        Tomorrow
      </button>
      <span>or</span>
      <input
        type="date"
        value={day}
        min={dayInputValue(tomorrow(now))}
        max={dayInputValue(latest)}
        onChange={(event) => {
          setDay(event.target.value);
          setError("");
        }}
        aria-label="Day it comes back"
      />
      <button type="button" className="secondary small" onClick={snoozeToPickedDay} disabled={!day}>
        Snooze
      </button>
      <button type="button" className="link-button" onClick={onCancel}>
        Cancel
      </button>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
