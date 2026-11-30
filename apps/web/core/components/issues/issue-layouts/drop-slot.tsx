/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */
// Labi modification: animated gap where the dragged work item will land (see LABI-CHANGES.md)
import { cn } from "@plane/utils";

export type TDropEdge = "top" | "bottom";
export type TDropSlot = { edge: TDropEdge; height: number } | null;

type Props = {
  /** Height of the dragged item, 0 keeps the slot closed. */
  height: number;
  /** Space between the slot and the item next to it. */
  gap?: number;
  edge: TDropEdge;
};

/** Opens a dashed gap of the dragged item's size, so the items around it slide to make room. */
export function DropSlot({ height, gap = 0, edge }: Props) {
  return (
    <div
      aria-hidden
      data-labi-drop-slot={height > 0 ? "open" : "closed"}
      className={cn("flex overflow-hidden transition-[height] duration-150 ease-out motion-reduce:transition-none", {
        "items-start": edge === "top",
        "items-end": edge === "bottom",
      })}
      style={{ height: height > 0 ? height + gap : 0 }}
    >
      <div
        className="w-full shrink-0 rounded-lg border-2 border-dashed border-accent-strong bg-accent-primary/10"
        style={{ height }}
      />
    </div>
  );
}

/** Same slot object when nothing changed, so pointer moves during a drag do not re-render. */
export const nextDropSlot = (current: TDropSlot, next: TDropSlot): TDropSlot =>
  current?.edge === next?.edge && current?.height === next?.height ? current : next;
