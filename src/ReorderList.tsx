import { useState } from "react";
import type { DragEvent, ReactNode } from "react";

interface ReorderListProps<T> {
  items: T[];
  keyOf: (item: T) => string;
  // Used for the ↑/↓ buttons' labels ("Move Gym up").
  nameOf: (item: T) => string;
  onMove: (item: T, toIndex: number) => void;
  renderItem: (item: T) => ReactNode;
  className?: string;
  itemClassName?: (item: T) => string;
}

// A list whose items can be dragged by their ⠿ handle, or moved with ↑/↓ buttons (for keyboards
// and touch screens). Only the handle is draggable, so text boxes inside items still work normally.
export default function ReorderList<T>({ items, keyOf, nameOf, onMove, renderItem, className = "", itemClassName }: ReorderListProps<T>) {
  const [dragged, setDragged] = useState<T | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  function dragOver(event: DragEvent<HTMLLIElement>, index: number) {
    if (dragged === null) return;
    event.preventDefault();
    // Dropping on the lower half of an item puts the dragged one after it.
    const rect = event.currentTarget.getBoundingClientRect();
    setDropIndex(event.clientY > rect.top + rect.height / 2 ? index + 1 : index);
  }

  function finish() {
    setDragged(null);
    setDropIndex(null);
  }

  function drop() {
    if (dragged !== null && dropIndex !== null) {
      const from = items.indexOf(dragged);
      onMove(dragged, dropIndex > from ? dropIndex - 1 : dropIndex);
    }
    finish();
  }

  return (
    <ol className={`reorder-list ${className}`}>
      {items.map((item, index) => {
        const key = keyOf(item);
        const classes = [
          "reorder-item",
          itemClassName?.(item) ?? "",
          dragged === item ? "dragging" : "",
          dropIndex === index ? "drop-before" : "",
          dropIndex === index + 1 && index === items.length - 1 ? "drop-after" : "",
        ];
        return (
          <li
            key={key}
            className={classes.join(" ").trim()}
            onDragOver={(event) => dragOver(event, index)}
            onDrop={(event) => {
              event.preventDefault();
              drop();
            }}
          >
            <span
              className="drag-handle"
              aria-hidden="true"
              title="Drag to reorder"
              draggable
              onDragStart={(event) => {
                setDragged(item);
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", key);
                // Show the whole row moving, not just the handle.
                const row = event.currentTarget.closest("li");
                if (row) event.dataTransfer.setDragImage(row, 16, 16);
              }}
              onDragEnd={finish}
            >
              ⠿
            </span>
            <div className="reorder-content">{renderItem(item)}</div>
            <span className="reorder-arrows">
              <button type="button" className="icon-button" disabled={index === 0} onClick={() => onMove(item, index - 1)} aria-label={`Move ${nameOf(item)} up`}>
                ↑
              </button>
              <button type="button" className="icon-button" disabled={index === items.length - 1} onClick={() => onMove(item, index + 1)} aria-label={`Move ${nameOf(item)} down`}>
                ↓
              </button>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
