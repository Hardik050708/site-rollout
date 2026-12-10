from datetime import datetime
from json import dumps

import frappe
from frappe.sessions import get_csrf_token
from werkzeug.wrappers import Response


ASSET_KINDS = {"photo", "floorPlan", "drawing", "boqSource"}
PHOTO_CATEGORIES = {"Recce", "DPR", "Snag", "GRN/Material", "Handover"}


@frappe.whitelist(methods=["GET"])
def csrf_token():
    return Response(
        dumps({"message": get_csrf_token()}),
        mimetype="application/json",
        headers={"Cache-Control": "private, no-store"},
    )


@frappe.whitelist(methods=["POST"])
def save_project_file():
    form = frappe.form_dict
    content = getattr(frappe.local, "uploaded_file", None)
    filename = getattr(frappe.local, "uploaded_filename", None)
    if not content or not filename or form.get("doctype") != "Project" or not form.get("docname"):
        frappe.throw("Choose a file and an existing Project.")

    project = frappe.get_doc("Project", form.docname)
    project.check_permission("write")
    kind = form.get("site_asset_kind")
    category = form.get("site_photo_category")
    stage = form.get("site_comparison_stage")
    mime_type = form.get("site_mime_type") or "application/octet-stream"
    if kind not in ASSET_KINDS:
        frappe.throw("Choose a site attachment type.")
    if kind == "photo" and (category not in PHOTO_CATEGORIES or mime_type not in {"image/jpeg", "image/webp"}):
        frappe.throw("Supply a photo category and a JPEG or WebP image.")
    if stage and stage not in {"Before", "After"}:
        frappe.throw("Choose a valid comparison stage.")

    try:
        timestamp = datetime.fromisoformat((form.get("site_captured_at") or "").replace("Z", "+00:00"))
    except ValueError:
        frappe.throw("Provide a valid capture time.")
    if timestamp.utcoffset() is None:
        frappe.throw("Include the capture time zone.")

    return frappe.get_doc({
        "doctype": "File",
        "attached_to_doctype": "Project",
        "attached_to_name": project.name,
        "folder": "Home",
        "file_name": filename,
        "is_private": 1,
        "content": content,
        "site_asset_kind": kind,
        "site_photo_category": category if kind == "photo" else None,
        "site_captured_at": form.site_captured_at,
        "site_zone": form.get("site_zone"),
        "site_mime_type": mime_type,
        "site_comparison_stage": stage if kind == "photo" else None,
        "site_comparison_key": form.get("site_comparison_key") if kind == "photo" else None,
    }).insert().as_dict(no_nulls=True)
