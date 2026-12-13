"""
app/monitor/scanner.py
----------------------
Core file integrity logic.

PUBLIC FUNCTIONS
----------------
  validate_path(filepath, monitor_root) - Authorisation check using pathlib.
  compute_hash(filepath)                - SHA-256 hex digest of a file.
  add_file(filepath)                    - Register a file and capture its baseline.
  scan_all_files(app)                   - Scan every monitored file for changes.

SECURITY MODEL
--------------
Every file path that enters the system passes through validate_path() before
any disk I/O or database write occurs.  validate_path() uses pathlib.Path.resolve()
to canonicalise the path (eliminating '..', symlinks and Windows junctions), then
checks that the result sits inside the configured MONITOR_ROOT directory.

This prevents:
  - Directory traversal  (../../windows/system32/...)
  - Symlink/junction escapes pointing outside MONITOR_ROOT
  - Null-byte injection  (rejected by pathlib before resolve())
  - Monitoring of OS system files, user home files or any path
    outside the explicitly authorised directory tree

The MONITOR_ROOT defaults to the project's own monitored_files/ directory and
can be overridden via the FIMS_MONITOR_ROOT environment variable.
"""

import hashlib
import os
from datetime import datetime, timezone
from pathlib import Path


# ---------------------------------------------------------------------------
# Helper: timezone-aware UTC "now"
# ---------------------------------------------------------------------------
def _utcnow():
    """
    Return the current UTC time as a timezone-aware datetime.

    datetime.utcnow() is deprecated in Python 3.12+.
    datetime.now(timezone.utc) is the modern, preferred replacement.
    """
    return datetime.now(timezone.utc)


# ---------------------------------------------------------------------------
# validate_path — the security gate for all file operations
# ---------------------------------------------------------------------------
def validate_path(filepath, monitor_root):
    """
    Check that filepath is a regular file inside monitor_root.

    Uses pathlib.Path.resolve() to canonicalise the path.  resolve() calls
    the OS to expand symlinks and Windows junctions, so the result is the
    real on-disk location.  We then verify that this real location sits
    under monitor_root with a simple string-prefix check on the resolved
    paths.

    Args:
        filepath    (str | Path): The path supplied by the user.
        monitor_root (str | Path): The authorised root directory
                                   (from app.config["MONITOR_ROOT"]).

    Returns:
        (pathlib.Path, None)         — resolved canonical path if valid.
        (None, error_message_str)    — None plus a human-readable reason
                                       if the path is invalid or unauthorised.
    """
    # --- Step 1: null-byte check ---
    # Null bytes in a path string can confuse C-level OS calls on some
    # platforms.  Reject them before we touch the filesystem.
    raw = str(filepath)
    if "\x00" in raw:
        return None, "File path contains invalid characters."

    # --- Step 2: resolve to canonical absolute path ---
    # Path.resolve() on a non-existent path behaves differently on
    # Python 3.5 vs 3.6+.  On 3.6+ with strict=False (the default),
    # it resolves as much as possible without raising FileNotFoundError.
    # We use strict=False here and check existence ourselves afterwards.
    try:
        resolved = Path(raw).resolve()
        root     = Path(monitor_root).resolve()
    except (ValueError, OSError) as exc:
        return None, f"Invalid file path: {exc}"

    # --- Step 3: authorisation check (must be inside MONITOR_ROOT) ---
    # We compare string representations of resolved paths.
    # We append os.sep to root to avoid false prefix matches
    # e.g. /tmp/monitored_files2 matching /tmp/monitored_files
    root_str     = str(root)
    resolved_str = str(resolved)

    inside = (
        resolved_str == root_str                              # exact root (edge case)
        or resolved_str.startswith(root_str + os.sep)        # inside root
    )

    if not inside:
        return None, (
            "Access denied: file is outside the authorised monitoring directory. "
            f"Only files under '{root_str}' may be monitored."
        )

    # --- Step 4: must be a regular file (not a directory, device, etc.) ---
    if not resolved.is_file():
        return None, f"File not found or is not a regular file: {resolved}"

    return resolved, None


# ---------------------------------------------------------------------------
# compute_hash — pure function, no Flask context required
# ---------------------------------------------------------------------------
def compute_hash(filepath):
    """
    Compute the SHA-256 hash of a file.

    The file is read in 8 KB chunks so large files don't use too much memory.
    This function performs NO authorisation check — always call validate_path()
    before calling compute_hash() on user-supplied input.

    Returns:
        str  - 64-character lowercase hex digest on success.
        None - if the file cannot be read (deleted, permission denied, etc.).
    """
    sha256 = hashlib.sha256()

    try:
        with open(filepath, "rb") as f:
            # Read the file in 8192-byte (8 KB) blocks
            for chunk in iter(lambda: f.read(8192), b""):
                sha256.update(chunk)
        return sha256.hexdigest()
    except (FileNotFoundError, PermissionError, OSError):
        # Return None so the caller can handle the missing/unreadable file case
        return None


# ---------------------------------------------------------------------------
# add_file — register a file and capture its baseline hash
# ---------------------------------------------------------------------------
def add_file(filepath):
    """
    Add a file to the FIMS watchlist.

    Steps:
      1. Validate the path is inside MONITOR_ROOT (security gate).
      2. Check the file is not already monitored.
      3. Compute its SHA-256 hash as the baseline.
      4. Save a MonitoredFile record and log an ADDED event.

    Returns:
        (True,  success_message)  on success
        (False, error_message)    on failure
    """
    # Import here to avoid circular imports at module load time
    from flask import current_app
    from app import db
    from app.models import MonitoredFile, EventLog

    # --- Security gate: resolve and authorise the path ---
    monitor_root = current_app.config.get("MONITOR_ROOT")
    resolved, error = validate_path(filepath, monitor_root)
    if error:
        return False, error

    canonical = str(resolved)

    # --- Duplicate check ---
    existing = MonitoredFile.query.filter_by(filepath=canonical).first()
    if existing:
        return False, f"File is already being monitored: {canonical}"

    # --- Hash computation ---
    baseline_hash = compute_hash(canonical)
    if baseline_hash is None:
        return False, f"Could not read file: {canonical}"

    # --- Database write ---
    new_file = MonitoredFile(
        filepath=canonical,
        filename=resolved.name,
        baseline_hash=baseline_hash,
        current_hash=baseline_hash,
        status="OK",
    )
    db.session.add(new_file)

    log_entry = EventLog(
        filepath=canonical,
        event_type="ADDED",
        old_hash=None,
        new_hash=baseline_hash,
    )
    db.session.add(log_entry)
    db.session.commit()

    return True, f"Now monitoring: {canonical}"


# ---------------------------------------------------------------------------
# scan_all_files — periodic integrity check called by the scheduler
# ---------------------------------------------------------------------------
def scan_all_files(app):
    """
    Scan every file in the watchlist and detect integrity changes.

    Called by the background scheduler AND by the /api/scan-now endpoint.

    For each monitored file:
      - If the stored path is now outside MONITOR_ROOT (e.g. MONITOR_ROOT
        was reconfigured), skip it and mark it DELETED for safety.
      - If the file still exists: compare its current hash to the baseline.
          Match   → status = OK
          Mismatch → status = MODIFIED, log a MODIFIED event
      - If the file is gone: status = DELETED, log a DELETED event

    The app context is pushed here so the scheduler thread can safely
    access the database and app.config.
    """
    from app import db
    from app.models import MonitoredFile, EventLog

    with app.app_context():
        monitor_root = app.config.get("MONITOR_ROOT")
        files = MonitoredFile.query.all()

        for monitored in files:
            now = _utcnow()

            # Re-validate the stored path on every scan.
            # This catches files that were added under one MONITOR_ROOT and
            # the config was later changed, or symlink targets that now escape.
            _, auth_error = validate_path(monitored.filepath, monitor_root)
            if auth_error:
                # Path is no longer authorised — treat as deleted for safety.
                if monitored.status != "DELETED":
                    db.session.add(EventLog(
                        filepath=monitored.filepath,
                        event_type="DELETED",
                        old_hash=monitored.current_hash,
                        new_hash=None,
                    ))
                monitored.status = "DELETED"
                monitored.current_hash = None
                monitored.last_checked = now
                continue

            current_hash = compute_hash(monitored.filepath)

            if current_hash is None:
                # File is gone from disk
                if monitored.status != "DELETED":
                    db.session.add(EventLog(
                        filepath=monitored.filepath,
                        event_type="DELETED",
                        old_hash=monitored.current_hash,
                        new_hash=None,
                    ))
                monitored.status = "DELETED"
                monitored.current_hash = None
                monitored.last_checked = now

            else:
                monitored.current_hash = current_hash
                monitored.last_checked = now

                if current_hash != monitored.baseline_hash:
                    if monitored.status != "MODIFIED":
                        db.session.add(EventLog(
                            filepath=monitored.filepath,
                            event_type="MODIFIED",
                            old_hash=monitored.baseline_hash,
                            new_hash=current_hash,
                        ))
                    monitored.status = "MODIFIED"
                else:
                    if monitored.status != "OK":
                        db.session.add(EventLog(
                            filepath=monitored.filepath,
                            event_type="RESTORED",
                            old_hash=monitored.baseline_hash,
                            new_hash=current_hash,
                        ))
                    monitored.status = "OK"

        db.session.commit()
