import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { SearchItem, SearchKind } from "./search/search";
import { highlightParts, matchingLine, queryWords, RESULTS_PER_GROUP, search } from "./search/search";

interface SearchPanelProps {
  items: SearchItem[];
  // Matches on tabs hidden in Layout or parts hidden in Simplify, which can't be opened, so they're only counted.
  hiddenItems: SearchItem[];
  onGo: (item: SearchItem) => void;
  onClose: () => void;
}

function Highlighted({ text, words }: { text: string; words: string[] }) {
  return (
    <>
      {highlightParts(text, words).map((part, index) => (part.match ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>))}
    </>
  );
}

// The search box over the page: results grouped by type, arrow keys to move, Enter to go.
export default function SearchPanel({ items, hiddenItems, onGo, onClose }: SearchPanelProps) {
  const [query, setQuery] = useState("");
  // The picked result; -1 means none yet (↓ picks the first, Enter goes to the top one).
  const [active, setActive] = useState(-1);
  const [expanded, setExpanded] = useState<Set<SearchKind>>(new Set());
  const listRef = useRef<HTMLDivElement>(null);
  const words = queryWords(query);
  const groups = useMemo(() => search(items, query), [items, query]);
  const hiddenMatches = useMemo(() => search(hiddenItems, query).reduce((sum, group) => sum + group.results.length, 0), [hiddenItems, query]);
  // The results showing, in order, for the arrow keys.
  const shown = groups.flatMap((group) => (expanded.has(group.kind) ? group.results : group.results.slice(0, RESULTS_PER_GROUP)));

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function keyDown(event: KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (shown.length === 0) return;
      setActive((index) => {
        if (index === -1) return event.key === "ArrowDown" ? 0 : shown.length - 1;
        return (index + (event.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length;
      });
    } else if (event.key === "Enter" && shown.length > 0) {
      event.preventDefault();
      onGo(shown[active] ?? shown[0]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    }
  }

  let index = -1;
  return (
    <div className="search-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="search-panel" role="dialog" aria-modal="true" aria-label="Search everything" onKeyDown={keyDown}>
        <input
          type="search"
          className="search-input"
          placeholder="Search assignments, notes, flashcards, events…"
          value={query}
          autoFocus
          aria-label="Search everything"
          aria-controls="search-results"
          aria-activedescendant={shown[active] ? `search-result-${active}` : undefined}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(-1);
            setExpanded(new Set());
          }}
        />
        <div className="search-results" id="search-results" ref={listRef} role="listbox" aria-label="Results">
          {words.length === 0 && <p className="help">Type to search everything in the app. Email isn't included here; use the Email tab's search for that.</p>}
          {words.length > 0 && groups.length === 0 && (
            <p className="status">
              {hiddenMatches > 0 ? `Nothing found for “${query.trim()}” on the tabs you're showing.` : `Nothing found for “${query.trim()}”. Try fewer words.`} (Email isn't searched here; use the Email tab's search.)
            </p>
          )}
          {groups.map((group) => {
            const visible = expanded.has(group.kind) ? group.results : group.results.slice(0, RESULTS_PER_GROUP);
            return (
              <div key={group.kind} className="search-group">
                <h3>
                  {group.label} <span className="count">{group.results.length}</span>
                </h3>
                {visible.map((item) => {
                  index += 1;
                  const mine = index;
                  return (
                    <button
                      type="button"
                      key={item.id}
                      id={`search-result-${mine}`}
                      data-index={mine}
                      role="option"
                      aria-selected={mine === active}
                      className={mine === active ? "search-result active" : "search-result"}
                      onMouseEnter={() => setActive(mine)}
                      onClick={() => onGo(item)}
                    >
                      <span className="search-result-title">
                        <Highlighted text={item.title} words={words} />
                      </span>
                      {item.snippet && item.kind === "note" && (
                        <span className="search-result-snippet">
                          <Highlighted text={matchingLine(item.snippet, words)} words={words} />
                        </span>
                      )}
                      <span className="search-result-detail">{item.detail}</span>
                    </button>
                  );
                })}
                {group.results.length > RESULTS_PER_GROUP && !expanded.has(group.kind) && (
                  <button type="button" className="link-button search-show-all" onClick={() => setExpanded(new Set([...expanded, group.kind]))}>
                    Show all {group.results.length}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {hiddenMatches > 0 && (
          <p className="help search-hidden-note">
            {hiddenMatches} more {hiddenMatches === 1 ? "match is" : "matches are"} in something you've hidden. Show it again in ⚙️ Layout or 🧹 Simplify to search there.
          </p>
        )}
        <p className="search-keys help">
          <kbd>↑</kbd> <kbd>↓</kbd> to move · <kbd>Enter</kbd> to go · <kbd>Esc</kbd> to close
        </p>
      </div>
    </div>
  );
}
