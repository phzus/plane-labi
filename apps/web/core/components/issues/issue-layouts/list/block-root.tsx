/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { MutableRefObject } from "react";
import React, { useEffect, useRef, useState } from "react";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { dropTargetForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { observer } from "mobx-react";
// plane helpers
import { useOutsideClickDetector } from "@plane/hooks";
// types
import type { IIssueDisplayProperties, TIssue, TIssueMap } from "@plane/types";
import { EIssueServiceType } from "@plane/types";
// components
import RenderIfVisible from "@/components/core/render-if-visible-HOC";
import { ListLoaderItemRow } from "@/components/ui/loader/layouts/list-layout-loader";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import type { TSelectionHelper } from "@/hooks/use-multiple-select";
import { usePlatformOS } from "@/hooks/use-platform-os";
// types
import { DropSlot, nextDropSlot } from "../drop-slot";
import type { TDropEdge, TDropSlot } from "../drop-slot";
import { HIGHLIGHT_CLASS, getIssueBlockId, isIssueNew } from "../utils";
import { IssueBlock } from "./block";
import type { TRenderQuickActions } from "./list-view-types";

type Props = {
  issueId: string;
  issuesMap: TIssueMap;
  updateIssue: ((projectId: string | null, issueId: string, data: Partial<TIssue>) => Promise<void>) | undefined;
  quickActions: TRenderQuickActions;
  canEditProperties: (projectId: string | undefined) => boolean;
  displayProperties: IIssueDisplayProperties | undefined;
  nestingLevel: number;
  spacingLeft?: number;
  containerRef: MutableRefObject<HTMLDivElement | null>;
  selectionHelpers: TSelectionHelper;
  groupId: string;
  isDragAllowed: boolean;
  canDropOverIssue: boolean;
  isParentIssueBeingDragged?: boolean;
  isLastChild?: boolean;
  /** Row right above this one in the group: dropping it here would not move it. */
  previousIssueId?: string;
  shouldRenderByDefault?: boolean;
  isEpic?: boolean;
};

export const IssueBlockRoot = observer(function IssueBlockRoot(props: Props) {
  const {
    issueId,
    issuesMap,
    groupId,
    updateIssue,
    quickActions,
    canEditProperties,
    displayProperties,
    nestingLevel,
    spacingLeft = 14,
    containerRef,
    isDragAllowed,
    canDropOverIssue,
    isParentIssueBeingDragged = false,
    isLastChild = false,
    previousIssueId,
    selectionHelpers,
    shouldRenderByDefault,
    isEpic = false,
  } = props;
  // states
  const [isExpanded, setExpanded] = useState<boolean>(false);
  const [dropSlot, setDropSlot] = useState<TDropSlot>(null);
  const [isCurrentBlockDragging, setIsCurrentBlockDragging] = useState(false);
  // ref
  const issueBlockRef = useRef<HTMLDivElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  // hooks
  const { isMobile } = usePlatformOS();
  // store hooks
  const { subIssues: subIssuesStore } = useIssueDetail(isEpic ? EIssueServiceType.EPICS : EIssueServiceType.ISSUES);

  const isSubIssue = nestingLevel !== 0;

  useEffect(() => {
    const blockElement = issueBlockRef.current;

    if (!blockElement) return;

    // Labi modification: animated gap instead of a 2px line. The block (row + gap) is the target and the
    // edge is measured on the row only, so opening the gap never flips the edge under the pointer.
    const edgeFor = (clientY: number): TDropEdge => {
      const rect = rowRef.current?.getBoundingClientRect();
      return isLastChild && rect && clientY > rect.top + rect.height / 2 ? "bottom" : "top";
    };

    return combine(
      dropTargetForElements({
        element: blockElement,
        // over itself counts as "same place", so dropping a row back where it was does nothing
        canDrop: () => !isSubIssue && canDropOverIssue,
        getData: ({ input }) => ({ id: issueId, type: "ISSUE", edge: edgeFor(input.clientY) }),
        onDrag: ({ self, source }) => {
          const edge = self.data.edge as TDropEdge;
          // no gap where the row would land in the same place: over itself or right below itself
          const isSamePlace = source.data?.id === issueId || (edge === "top" && source.data?.id === previousIssueId);
          const next: TDropSlot = isSamePlace ? null : { edge, height: source.element.getBoundingClientRect().height };
          setDropSlot((current) => nextDropSlot(current, next));
        },
        onDragLeave: () => setDropSlot(null),
        onDrop: () => setDropSlot(null),
      })
    );
  }, [issueId, isLastChild, previousIssueId, issueBlockRef, isSubIssue, canDropOverIssue]);

  useOutsideClickDetector(issueBlockRef, () => {
    issueBlockRef?.current?.classList?.remove(HIGHLIGHT_CLASS);
  });

  if (!issueId || !issuesMap[issueId]?.created_at) return null;

  const subIssues = subIssuesStore.subIssuesByIssueId(issueId);
  return (
    <div className="relative" ref={issueBlockRef} id={getIssueBlockId(issueId, groupId)}>
      <DropSlot edge="top" height={dropSlot?.edge === "top" ? dropSlot.height : 0} />
      <div ref={rowRef}>
        <RenderIfVisible
          key={`${issueId}`}
          root={containerRef}
          classNames={`relative ${isLastChild && !isExpanded ? "" : "border-b border-b-subtle"}`}
          verticalOffset={100}
          defaultValue={shouldRenderByDefault || (issuesMap[issueId] ? isIssueNew(issuesMap[issueId]) : false)}
          placeholderChildren={
            <ListLoaderItemRow shouldAnimate={false} renderForPlaceHolder defaultPropertyCount={4} />
          }
          shouldRecordHeights={isMobile}
        >
          <IssueBlock
            issueId={issueId}
            issuesMap={issuesMap}
            groupId={groupId}
            updateIssue={updateIssue}
            quickActions={quickActions}
            canEditProperties={canEditProperties}
            displayProperties={displayProperties}
            isExpanded={isExpanded}
            setExpanded={setExpanded}
            nestingLevel={nestingLevel}
            spacingLeft={spacingLeft}
            selectionHelpers={selectionHelpers}
            canDrag={!isSubIssue && isDragAllowed}
            isCurrentBlockDragging={isParentIssueBeingDragged || isCurrentBlockDragging}
            setIsCurrentBlockDragging={setIsCurrentBlockDragging}
            isEpic={isEpic}
          />
        </RenderIfVisible>
      </div>

      {isExpanded &&
        !isEpic &&
        subIssues?.map((subIssueId) => (
          <IssueBlockRoot
            key={`${subIssueId}`}
            issueId={subIssueId}
            issuesMap={issuesMap}
            updateIssue={updateIssue}
            quickActions={quickActions}
            canEditProperties={canEditProperties}
            displayProperties={displayProperties}
            nestingLevel={nestingLevel + 1}
            spacingLeft={spacingLeft + 12}
            containerRef={containerRef}
            selectionHelpers={selectionHelpers}
            groupId={groupId}
            isDragAllowed={isDragAllowed}
            canDropOverIssue={canDropOverIssue}
            isParentIssueBeingDragged={isParentIssueBeingDragged || isCurrentBlockDragging}
            shouldRenderByDefault={isExpanded}
          />
        ))}
      {isLastChild && <DropSlot edge="bottom" height={dropSlot?.edge === "bottom" ? dropSlot.height : 0} />}
    </div>
  );
});
