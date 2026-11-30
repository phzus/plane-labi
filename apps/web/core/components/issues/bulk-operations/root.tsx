/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */
// Labi modification: bulk actions for the selected work items instead of the upgrade banner (see LABI-CHANGES.md)
import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { CircleDashed, X } from "lucide-react";
import { useTranslation } from "@plane/i18n";
import { TOAST_TYPE, setToast } from "@plane/propel/toast";
import type { TIssue } from "@plane/types";
import { cn } from "@plane/utils";
import { MemberDropdown } from "@/components/dropdowns/member/dropdown";
import { StateDropdown } from "@/components/dropdowns/state/dropdown";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useMultipleSelectStore } from "@/hooks/store/use-multiple-select-store";
import { useIssueStoreType } from "@/hooks/use-issue-layout-store";
import { useIssuesActions } from "@/hooks/use-issues-actions";
import type { TSelectionHelper } from "@/hooks/use-multiple-select";

type Props = {
  className?: string;
  selectionHelpers: TSelectionHelper;
};

export const IssueBulkOperationsRoot = observer(function IssueBulkOperationsRoot(props: Props) {
  const { className, selectionHelpers } = props;
  const { t } = useTranslation();
  const { isSelectionActive, selectedEntityIds, clearSelection } = useMultipleSelectStore();
  const { updateIssue } = useIssuesActions(useIssueStoreType());
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const [isSaving, setIsSaving] = useState(false);

  // Esc drops the selection, like the selection in a file manager
  useEffect(() => {
    if (!isSelectionActive) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") clearSelection();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSelectionActive, clearSelection]);

  if (!isSelectionActive || selectionHelpers.isSelectionDisabled) return null;

  const issues = selectedEntityIds.map((id) => getIssueById(id)).filter((issue): issue is TIssue => !!issue);
  const projectIds = new Set(issues.map((issue) => issue.project_id));
  // states and members belong to a project: with items from several projects only the count is shown
  const projectId = projectIds.size === 1 ? (issues[0]?.project_id ?? undefined) : undefined;

  // ponytail: one PATCH per item (same permissions and activity log as editing each card); a bulk
  // endpoint only if selections of hundreds of items become common.
  const apply = async (data: Partial<TIssue>) => {
    if (!updateIssue || issues.length === 0) return;
    setIsSaving(true);
    const results = await Promise.allSettled(issues.map((issue) => updateIssue(issue.project_id, issue.id, data)));
    setIsSaving(false);
    const failed = results.filter((result) => result.status === "rejected").length;
    setToast(
      failed > 0
        ? { type: TOAST_TYPE.ERROR, title: t("labi_bulk.failed", { count: failed }) }
        : { type: TOAST_TYPE.SUCCESS, title: t("labi_bulk.updated", { count: issues.length }) }
    );
  };

  return (
    <div
      role="toolbar"
      aria-label={t("labi_bulk.toolbar")}
      className={cn(
        "animate-in fade-in slide-in-from-bottom-2 fixed bottom-6 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-subtle bg-surface-1 py-2 pr-2 pl-3.5 shadow-raised-200 duration-150",
        className
      )}
    >
      <span className="text-13 font-medium whitespace-nowrap text-primary" aria-live="polite">
        {t("labi_bulk.selected", { count: selectedEntityIds.length })}
      </span>
      {projectId && (
        <>
          <span className="bg-subtle h-5 w-px" aria-hidden />
          <StateDropdown
            value={null}
            onChange={(stateId) => void apply({ state_id: stateId })}
            projectId={projectId}
            buttonVariant="border-with-text"
            showDefaultState={false}
            // the stock button reads "State"; an action label matches "Assign to" next to it
            button={
              <span className="flex h-5 items-center gap-1.5 rounded-sm border-[0.5px] border-strong px-1.5 text-11 text-secondary hover:bg-layer-transparent-hover">
                <CircleDashed className="size-3" aria-hidden />
                {t("labi_bulk.state")}
              </span>
            }
            disabled={isSaving}
          />
          <MemberDropdown
            multiple={false}
            value={null}
            onChange={(memberId) => memberId && void apply({ assignee_ids: [memberId] })}
            projectId={projectId}
            buttonVariant="border-with-text"
            placeholder={t("labi_bulk.assignee")}
            disabled={isSaving}
          />
        </>
      )}
      <button
        type="button"
        onClick={clearSelection}
        className="grid size-7 place-items-center rounded-md text-secondary hover:bg-layer-transparent-hover"
        aria-label={t("labi_bulk.clear")}
        title={t("labi_bulk.clear")}
      >
        <X className="size-4" />
      </button>
    </div>
  );
});
