/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */
// Labi modification: select several Kanban cards (checkbox, Shift+click, drag a box) — see LABI-CHANGES.md
import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import { useMultipleSelectStore } from "@/hooks/store/use-multiple-select-store";
import type { TEntityDetails, TSelectionHelper } from "@/hooks/use-multiple-select";

/** Selection helpers for the cards, without threading them through every Kanban component. */
export const KanbanSelectionContext = createContext<TSelectionHelper | null>(null);
export const useKanbanSelection = () => useContext(KanbanSelectionContext);

/** Entity group of a card: the column, plus the swimlane when the board has one. */
export const kanbanSelectionGroup = (groupId: string, subGroupId?: string | null) =>
  subGroupId && subGroupId !== "null" ? `${groupId}__${subGroupId}` : groupId;

type TBox = { left: number; top: number; right: number; bottom: number };

const START_DISTANCE = 6;
// a box only starts on the board background, never on something clickable or on a card
const NOT_BACKGROUND = "a,button,input,textarea,select,label,[role=button],[role=menu],[contenteditable=true]";

const intersects = (a: DOMRect, b: TBox) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

const cardsInBox = (container: HTMLElement, box: TBox): TEntityDetails[] =>
  Array.from(container.querySelectorAll<HTMLElement>("[data-labi-select-id]"))
    .filter((card) => intersects(card.getBoundingClientRect(), box))
    .map((card) => ({ entityID: card.dataset.labiSelectId ?? "", groupID: card.dataset.labiSelectGroup ?? "" }));

/**
 * Drag on the empty board to draw a box; the cards it touches are selected live.
 * Shift/Ctrl/Cmd keep the current selection. A plain click on the background clears it.
 */
export function useLassoSelect(containerRef: MutableRefObject<HTMLElement | null>, enabled: boolean) {
  const [box, setBox] = useState<TBox | null>(null);
  const store = useMultipleSelectStore();
  const storeRef = useRef(store);
  storeRef.current = store;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !enabled) return;

    const onPointerDown = (down: PointerEvent) => {
      const target = down.target as HTMLElement | null;
      if (down.button !== 0 || !target || target.closest(NOT_BACKGROUND) || target.closest("[data-labi-select-id]"))
        return;
      const keep = down.shiftKey || down.ctrlKey || down.metaKey;
      const kept = new Set(keep ? storeRef.current.selectedEntityIds : []);
      let inBox = new Map<string, TEntityDetails>();
      let active = false;

      const onPointerMove = (move: PointerEvent) => {
        if (!active) {
          if (Math.hypot(move.clientX - down.clientX, move.clientY - down.clientY) < START_DISTANCE) return;
          active = true;
          document.body.style.userSelect = "none";
          if (!keep) storeRef.current.clearSelection();
        }
        const next: TBox = {
          left: Math.min(down.clientX, move.clientX),
          top: Math.min(down.clientY, move.clientY),
          right: Math.max(down.clientX, move.clientX),
          bottom: Math.max(down.clientY, move.clientY),
        };
        setBox(next);
        const hits = new Map(cardsInBox(container, next).map((entity) => [entity.entityID, entity]));
        const added = [...hits.values()].filter((entity) => !inBox.has(entity.entityID));
        const left = [...inBox.values()].filter((entity) => !hits.has(entity.entityID) && !kept.has(entity.entityID));
        if (added.length) storeRef.current.bulkUpdateSelectedEntityDetails(added, "add");
        if (left.length) storeRef.current.bulkUpdateSelectedEntityDetails(left, "remove");
        inBox = hits;
      };

      const onPointerUp = () => {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        document.body.style.userSelect = "";
        setBox(null);
        if (!active && !keep) storeRef.current.clearSelection();
      };

      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
    };

    container.addEventListener("pointerdown", onPointerDown);
    return () => container.removeEventListener("pointerdown", onPointerDown);
  }, [containerRef, enabled]);

  return box;
}

/** Turns the board background into a selection area and draws the translucent box while selecting. */
export function LassoLayer(props: { containerRef: MutableRefObject<HTMLElement | null>; enabled: boolean }) {
  const box = useLassoSelect(props.containerRef, props.enabled);
  if (!box) return null;
  return (
    <div
      aria-hidden
      data-labi-lasso
      className="pointer-events-none fixed z-40 rounded-sm border border-accent-strong bg-accent-primary/10"
      style={{ left: box.left, top: box.top, width: box.right - box.left, height: box.bottom - box.top }}
    />
  );
}
