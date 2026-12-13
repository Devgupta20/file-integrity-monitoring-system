"""
app/monitor/scanner.py
----------------------
Core file integrity logic.

Functions:
  compute_hash(filepath)       - Return the SHA-256 hex digest of a file.
  add_file(filepath)           - Add a file to the watchlist with its baseline hash.
  scan_all_files(app)          - Scan every monitored file and update statuses.
"""

import hashlib
import os
from datetime import datetime


def compute_hash(filepath):
    """
    Compute the SHA-256 hash of a file.

    The file is read in 8 KB chunks so large files don't use too much memory.

    Returns:
        str  - hex digest string (64 characters) on success
        None - if the file cannot be read (e.g. deleted or permission denied)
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


def add_file(filepath):
    """
    Add a file to the FIMS watchlist.

    Steps:
      1. Validate the file exists on disk.
      2. Check the file is not already monitored.
      3. Compute its SHA-256 hash as the baseline.
      4. Save a MonitoredFile record and log an ADDED event.

    Returns:
        (True,  success_message)  on success
        (False, error_message)    on failure
    """
    # Import here to avoid circular imports at module load time
    from app import db
    from app.models import MonitoredFile, EventLog

    # --- Validation ---
    filepath = os.path.abspath(filepath)   # Normalize to absolute path

    if not os.path.isfile(filepath):
        return False, f"File not found: {filepath}"

    # Prevent duplicate entries
    existing = MonitoredFile.query.filter_by(filepath=filepath).first()
    if existing:
        return False, f"File is already being monitored: {filepath}"

    # --- Hash computation ---
    baseline_hash = compute_hash(filepath)
    if baseline_hash is None:
        return False, f"Could not read file: {filepath}"

    # --- Database write ---
    new_file = MonitoredFile(
        filepath=filepath,
        filename=os.path.basename(filepath),
        baseline_hash=baseline_hash,
        current_hash=baseline_hash,
        status="OK",
    )
    db.session.add(new_file)

    # Log the ADDED event
    log_entry = EventLog(
        filepath=filepath,
        event_type="ADDED",
        old_hash=None,
        new_hash=baseline_hash,
    )
    db.session.add(log_entry)
    db.session.commit()

    return True, f"Now monitoring: {filepath}"


def scan_all_files(app):
    """
    Scan every file in the watchlist and detect integrity changes.

    This function is called by the background scheduler AND by the
    'Scan Now' button in the dashboard.

    For each monitored file:
      - If the file still exists: compare its current hash to the baseline.
        * Match   → status = OK
        * Mismatch → status = MODIFIED, log a MODIFIED event
      - If the file is gone:
        * status = DELETED, log a DELETED event

    The app context must be active when this is called; we push one here
    so the scheduler thread can safely access the database.
    """
    from app import db
    from app.models import MonitoredFile, EventLog

    with app.app_context():
        files = MonitoredFile.query.all()

        for monitored in files:
            current_hash = compute_hash(monitored.filepath)
            now = datetime.utcnow()

            if current_hash is None:
                # File is gone from disk
                if monitored.status != "DELETED":
                    # Only log the first time we notice the deletion
                    log_entry = EventLog(
                        filepath=monitored.filepath,
                        event_type="DELETED",
                        old_hash=monitored.current_hash,
                        new_hash=None,
                    )
                    db.session.add(log_entry)

                monitored.status = "DELETED"
                monitored.current_hash = None
                monitored.last_checked = now

            else:
                monitored.current_hash = current_hash
                monitored.last_checked = now

                if current_hash != monitored.baseline_hash:
                    # File has changed since it was baselined
                    if monitored.status != "MODIFIED":
                        # Only log the transition, not every repeated scan
                        log_entry = EventLog(
                            filepath=monitored.filepath,
                            event_type="MODIFIED",
                            old_hash=monitored.baseline_hash,
                            new_hash=current_hash,
                        )
                        db.session.add(log_entry)
                    monitored.status = "MODIFIED"
                else:
                    # Hashes match – file is intact
                    if monitored.status != "OK":
                        # File was previously flagged but is now clean
                        log_entry = EventLog(
                            filepath=monitored.filepath,
                            event_type="RESTORED",
                            old_hash=monitored.baseline_hash,
                            new_hash=current_hash,
                        )
                        db.session.add(log_entry)
                    monitored.status = "OK"

        db.session.commit()
