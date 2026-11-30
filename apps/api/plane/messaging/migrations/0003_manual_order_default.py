# SPDX-License-Identifier: AGPL-3.0-only
# Labi modification: manual order is the default so people can drag work items to prioritize. See LABI-CHANGES.md.
from django.db import migrations

USER_PROPERTY_MODELS = ("ProjectUserProperty", "CycleUserProperties", "ModuleUserProperties")
STEP = 65535


def to_manual(display_filters):
    """Returns the new filters for the old default ("-created_at" or unset), or None when the person chose another."""
    if (display_filters or {}).get("order_by") not in ("-created_at", None):
        return None
    return {**(display_filters or {}), "order_by": "sort_order"}


def renumber(issues):
    """Unique, evenly spaced sort_order per project, keeping the current manual order (ties: newest first).

    Expects issues ordered by project, sort_order, -created_at. Equal values make a drop between them a no-op.
    """
    position = {}
    for issue in issues:
        position[issue.project_id] = position.get(issue.project_id, 0) + 1
        issue.sort_order = position[issue.project_id] * STEP
    return issues


def apply(apps, schema_editor):
    for name in USER_PROPERTY_MODELS:
        model = apps.get_model("db", name)
        changed = []
        for row in model.objects.all().iterator():
            updated = to_manual(row.display_filters)
            if updated is not None:
                row.display_filters = updated
                changed.append(row)
        model.objects.bulk_update(changed, ["display_filters"], batch_size=200)

    issue = apps.get_model("db", "Issue")
    issues = list(issue._base_manager.order_by("project_id", "sort_order", "-created_at").only("id", "project_id"))
    issue._base_manager.bulk_update(renumber(issues), ["sort_order"], batch_size=200)


class Migration(migrations.Migration):
    dependencies = [("messaging", "0002_kanban_default_layout")]

    operations = [migrations.RunPython(apply, migrations.RunPython.noop)]
