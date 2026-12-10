"""Install the Site Rollout schema on an ERPNext/Frappe v15 site."""

import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields

ROLE = "Site Rollout User"
MODULE = "Site Rollout"
TRADE = "Civil\nCarpentry\nMEP/Electrical\nHVAC\nLighting\nSignage\nOther"


def field(name, kind="Data", options=None, **settings):
    specification = {
        "fieldname": name,
        "label": name.replace("_", " ").title(),
        "fieldtype": kind,
        **settings,
    }
    if options is not None:
        specification["options"] = options
    return specification


def project(unique=0):
    return field("project", "Link", "Project", reqd=1, unique=unique, search_index=1)


def item_fields():
    return [
        field("line_id", reqd=1),
        field("item_code", reqd=1, in_list_view=1),
        field("erp_item", "Link", "Item"),
        field("trade", "Select", TRADE, reqd=1, in_list_view=1),
        field("description", "Small Text", reqd=1, in_list_view=1),
        field("uom", reqd=1),
        field("boq_qty", "Float", non_negative=1),
        field("executed_qty", "Float", non_negative=1),
        field("boq_rate", "Currency", non_negative=1),
        field("actual_rate", "Currency", non_negative=1),
        field("has_budget_amount", "Check"),
        field("budget_amount", "Currency", non_negative=1),
        field("vendor", "Link", "Supplier"),
        field("vendor_name"),
    ]


def specs():
    return {
        "Site BOQ Item": {"istable": 1, "fields": item_fields()},
        "Site BOQ": {
            "autoname": "field:project",
            "fields": [project(unique=1), field("items", "Table", "Site BOQ Item")],
        },
        "Recce Checklist": {"fields": [
            project(), field("surveyed_on", "Date", reqd=1), field("surveyed_by", reqd=1),
            field("checks", "JSON", reqd=1),
        ]},
        "Site Snag": {"title_field": "title", "fields": [
            project(), field("title", reqd=1, in_list_view=1), field("description", "Small Text"),
            field("trade", "Select", TRADE, reqd=1), field("contractor", "Link", "Supplier"),
            field("priority", "Select", "Low\nMedium\nHigh\nCritical", reqd=1),
            field("status", "Select", "Open\nIn Progress\nResolved\nVerified", reqd=1, in_list_view=1),
            field("due_date", "Date"), field("opened_at", reqd=1), field("plan_position", "JSON"),
            field("before_photo", "Link", "File"), field("after_photo", "Link", "File"),
            field("comment_thread", "JSON"), field("task", "Link", "Task"),
        ]},
        "Site DPR": {"fields": [
            project(), field("report_date", "Date", reqd=1, in_list_view=1),
            field("work_summary", "Small Text", reqd=1), field("weather"), field("blockers", "Small Text"),
            field("labor", "JSON"), field("boq_progress", "JSON"), field("deliveries", "JSON"),
            field("photos", "JSON"),
        ]},
        "Site Variation": {"title_field": "title", "fields": [
            project(), field("title", reqd=1, in_list_view=1), field("reason", "Small Text", reqd=1),
            field("requested_on", "Date", reqd=1),
            field("status", "Select", "Draft\nPending Approval\nApproved\nRejected", reqd=1),
            field("scope_lines", "JSON", reqd=1),
        ]},
        "Site Drawing Revision": {"title_field": "title", "fields": [
            project(), field("drawing_code", reqd=1, in_list_view=1), field("title", reqd=1),
            field("version_label", reqd=1, in_list_view=1),
            field("status", "Select", "Under Review\nApproved\nSuperseded", reqd=1),
            field("uploaded_at", reqd=1), field("drawing_file", "Link", "File", reqd=1),
            field("audit_trail", "JSON"),
        ]},
    }


def custom_fields():
    return {
        "Project": [
            field("site_code", unique=1, insert_after="project_name"),
            field("city", insert_after="site_code"),
            field("carpet_area_sqft", "Float", non_negative=1, insert_after="city"),
            field("handover_target_date", "Date", insert_after="expected_end_date"),
            field("site_brand", insert_after="carpet_area_sqft"),
            field("site_manager", insert_after="site_brand"),
            field("site_currency", "Link", "Currency", default="INR", insert_after="company"),
            field("site_phase", "Select", "Recce\nDesign\nExecution\nHandover\nComplete", default="Recce", insert_after="site_manager"),
            field("site_health", "Select", "On Track\nMargin Bleed Risk\nSchedule Delay", default="On Track", insert_after="site_phase"),
            field("site_readiness_percent", "Percent", default=0, insert_after="site_health"),
            field("floor_plan_file", "Link", "File", insert_after="site_readiness_percent"),
        ],
        "File": [
            field("site_asset_kind", "Select", "\nphoto\nfloorPlan\ndrawing\nboqSource", insert_after="file_name"),
            field("site_photo_category", "Select", "\nRecce\nDPR\nSnag\nGRN/Material\nHandover", insert_after="site_asset_kind"),
            field("site_captured_at", insert_after="site_photo_category"),
            field("site_zone", insert_after="site_captured_at"),
            field("site_mime_type", insert_after="site_zone"),
            field("site_comparison_stage", "Select", "\nBefore\nAfter", insert_after="site_mime_type"),
            field("site_comparison_key", insert_after="site_comparison_stage"),
        ],
        "Material Request": [
            field("site_project", "Link", "Project", search_index=1, insert_after="company"),
            field("site_request_key", unique=1, no_copy=1, insert_after="site_project"),
        ],
        "Material Request Item": [field("site_boq_line_id", insert_after="project")],
        "Purchase Order Item": [field("site_boq_line_id", insert_after="project")],
    }


def install():
    if not frappe.db.exists("Module Def", MODULE):
        frappe.throw(f"Install the site_rollout Frappe app with module {MODULE} first.")
    if not frappe.db.exists("Role", ROLE):
        frappe.get_doc({"doctype": "Role", "role_name": ROLE, "desk_access": 1}).insert()
    for name, spec in specs().items():
        if frappe.db.exists("DocType", name):
            existing = frappe.get_doc("DocType", name)
            required = {item["fieldname"] for item in spec["fields"]}
            missing = required.difference(item.fieldname for item in existing.fields)
            if existing.module != MODULE or missing:
                frappe.throw(f"Review the existing {name} DocType before continuing. Missing fields: {', '.join(sorted(missing))}")
            continue
        child = spec.get("istable", 0)
        permissions = [] if child else [
            {"role": role, "read": 1, "write": 1, "create": 1, "report": 1}
            for role in (ROLE, "System Manager")
        ]
        frappe.get_doc({
            "doctype": "DocType",
            "name": name,
            "module": MODULE,
            "custom": 1,
            "autoname": "hash",
            "istable": 0,
            "track_changes": 0 if child else 1,
            "permissions": permissions,
            **spec,
        }).insert()
    create_custom_fields(custom_fields(), update=True)
    frappe.clear_cache()
