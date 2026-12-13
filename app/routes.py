"""
app/routes.py
-------------
All Flask URL routes for FIMS.

Page routes:
  GET  /              -> redirect to /dashboard
  GET  /dashboard     -> main monitoring dashboard
  GET  /logs          -> event log page

API routes (return JSON):
  POST /api/add-file            -> add a file to the watchlist
  POST /api/remove-file/<id>    -> remove a file from the watchlist
  POST /api/rebaseline/<id>     -> accept current hash as new baseline
  POST /api/scan-now            -> run an immediate scan
  GET  /api/status              -> list all monitored files
  GET  /api/logs                -> list recent event log entries
"""

import os
from flask import Blueprint, render_template, request, jsonify, redirect, url_for, current_app

# db.session.get() is the SQLAlchemy 2.x preferred replacement for
# the legacy Query.get() (Model.query.get(id)) pattern.
# Using it here eliminates LegacyAPIWarning at runtime and in tests.

from app import db
from app.models import MonitoredFile, EventLog
from app.monitor.scanner import add_file, scan_all_files

# A Blueprint groups related routes; it is registered in app/__init__.py
main = Blueprint("main", __name__)


# ---------------------------------------------------------------------------
# Page Routes
# ---------------------------------------------------------------------------

@main.route("/")
def index():
    """Redirect the root URL to the dashboard."""
    return redirect(url_for("main.dashboard"))


@main.route("/dashboard")
def dashboard():
    """Render the main dashboard page (HTML)."""
    return render_template("dashboard.html")


@main.route("/files")
def files():
    """Render the monitored-files management page (FileGuard UI)."""
    return render_template("files.html")


@main.route("/logs")
def logs():
    """Render the event log page (HTML)."""
    return render_template("logs.html")


# ---------------------------------------------------------------------------
# API Routes
# ---------------------------------------------------------------------------

@main.route("/api/status")
def api_status():
    """
    Return a JSON list of all monitored files and their current status.
    The dashboard JavaScript polls this endpoint to refresh the table.
    """
    files = MonitoredFile.query.order_by(MonitoredFile.added_at.desc()).all()
    return jsonify([f.to_dict() for f in files])


@main.route("/api/logs")
def api_logs():
    """
    Return the 100 most recent event log entries as JSON.
    The logs page JavaScript fetches this to build the log table.
    """
    entries = (
        EventLog.query
        .order_by(EventLog.timestamp.desc())
        .limit(100)
        .all()
    )
    return jsonify([e.to_dict() for e in entries])


@main.route("/api/add-file", methods=["POST"])
def api_add_file():
    """
    Add a file to the monitoring watchlist.

    Expects a JSON body: { "filepath": "/absolute/path/to/file.txt" }

    Returns:
        200 { "success": true,  "message": "..." }
        400 { "success": false, "message": "..." }
    """
    data = request.get_json()

    # Input validation
    if not data or "filepath" not in data:
        return jsonify({"success": False, "message": "Missing 'filepath' in request body."}), 400

    filepath = data["filepath"].strip()
    if not filepath:
        return jsonify({"success": False, "message": "Filepath cannot be empty."}), 400

    success, message = add_file(filepath)

    if success:
        return jsonify({"success": True, "message": message}), 200
    else:
        return jsonify({"success": False, "message": message}), 400


@main.route("/api/remove-file/<int:file_id>", methods=["POST"])
def api_remove_file(file_id):
    """
    Remove a file from the watchlist (does NOT delete the file from disk).

    Args:
        file_id (int): Primary key of the MonitoredFile record.
    """
    # db.session.get() is the SQLAlchemy 2.x API; replaces legacy Query.get()
    monitored = db.session.get(MonitoredFile, file_id)

    if not monitored:
        return jsonify({"success": False, "message": "File record not found."}), 404

    # Log the removal before deleting the record
    log_entry = EventLog(
        filepath=monitored.filepath,
        event_type="REMOVED",
        old_hash=monitored.current_hash,
        new_hash=None,
    )
    db.session.add(log_entry)
    db.session.delete(monitored)
    db.session.commit()

    return jsonify({"success": True, "message": f"Removed: {monitored.filename}"}), 200


@main.route("/api/rebaseline/<int:file_id>", methods=["POST"])
def api_rebaseline(file_id):
    """
    Accept the file's current state as the new trusted baseline.

    Useful when a file is intentionally modified and the user wants to
    clear the MODIFIED alert.

    Args:
        file_id (int): Primary key of the MonitoredFile record.
    """
    from app.monitor.scanner import compute_hash, validate_path

    # db.session.get() is the SQLAlchemy 2.x API; replaces legacy Query.get()
    monitored = db.session.get(MonitoredFile, file_id)

    if not monitored:
        return jsonify({"success": False, "message": "File record not found."}), 404

    # Re-validate the stored path is still inside MONITOR_ROOT before hashing.
    # Protects against a symlink target that has been redirected since registration.
    monitor_root = current_app.config.get("MONITOR_ROOT")
    _, auth_error = validate_path(monitored.filepath, monitor_root)
    if auth_error:
        return jsonify({"success": False, "message": auth_error}), 400

    new_hash = compute_hash(monitored.filepath)
    if new_hash is None:
        return jsonify({"success": False, "message": "File is not readable or no longer exists."}), 400

    # Log the rebaseline event before updating
    log_entry = EventLog(
        filepath=monitored.filepath,
        event_type="REBASELINED",
        old_hash=monitored.baseline_hash,
        new_hash=new_hash,
    )
    db.session.add(log_entry)

    # Update the record
    monitored.baseline_hash = new_hash
    monitored.current_hash  = new_hash
    monitored.status        = "OK"
    db.session.commit()

    return jsonify({"success": True, "message": f"Re-baselined: {monitored.filename}"}), 200


@main.route("/api/scan-now", methods=["POST"])
def api_scan_now():
    """
    Trigger an immediate file scan outside of the automatic schedule.
    Called when the user clicks 'Scan Now' in the dashboard.
    """
    scan_all_files(current_app._get_current_object())
    return jsonify({"success": True, "message": "Scan complete."}), 200


@main.route("/api/config")
def api_config():
    """
    Return safe, non-sensitive application configuration for the UI.

    Only values the frontend legitimately needs are exposed.
    SECRET_KEY, DATABASE_URL and other sensitive settings are intentionally
    excluded from this response.

    Returns JSON:
      {
        "monitor_root":    "/absolute/path/to/monitored_files",
        "scan_interval":   30
      }
    """
    return jsonify({
        "monitor_root":  current_app.config.get("MONITOR_ROOT", ""),
        "scan_interval": current_app.config.get("SCAN_INTERVAL_SECONDS", 30),
    })
