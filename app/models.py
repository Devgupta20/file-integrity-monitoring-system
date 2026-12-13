"""
app/models.py
-------------
SQLAlchemy database models for FIMS.

Two tables:
  - MonitoredFile : stores every file under watch and its current status.
  - EventLog      : stores every integrity event (add, modify, delete, etc.).
"""

from datetime import datetime, timezone
from app import db


def _utcnow():
    """
    Return current UTC time as a timezone-aware datetime.

    datetime.utcnow() is deprecated in Python 3.12+; using
    datetime.now(timezone.utc) is the modern replacement.
    SQLAlchemy column defaults accept a callable, so we pass this function.
    """
    return datetime.now(timezone.utc)


class MonitoredFile(db.Model):
    """
    Represents a file that FIMS is watching.

    baseline_hash  - the "trusted" hash captured when the file was first added
                     (or the last time the user clicked Re-baseline).
    current_hash   - the hash from the most recent scan.
    status         - one of: OK | MODIFIED | DELETED
    """

    __tablename__ = "monitored_file"

    id             = db.Column(db.Integer, primary_key=True)
    filepath       = db.Column(db.Text, nullable=False, unique=True)
    filename       = db.Column(db.Text, nullable=False)
    baseline_hash  = db.Column(db.Text, nullable=False)
    current_hash   = db.Column(db.Text, nullable=True)
    status         = db.Column(db.Text, nullable=False, default="OK")
    added_at       = db.Column(db.DateTime, default=_utcnow)
    last_checked   = db.Column(db.DateTime, nullable=True)

    def to_dict(self):
        """Return a plain dict so Flask can serialize this to JSON."""
        return {
            "id":            self.id,
            "filepath":      self.filepath,
            "filename":      self.filename,
            "baseline_hash": self.baseline_hash,
            "current_hash":  self.current_hash,
            "status":        self.status,
            "added_at":      self.added_at.strftime("%Y-%m-%d %H:%M:%S") if self.added_at else None,
            "last_checked":  self.last_checked.strftime("%Y-%m-%d %H:%M:%S") if self.last_checked else None,
        }


class EventLog(db.Model):
    """
    Records every integrity-related event detected by the scanner.

    event_type - one of: ADDED | MODIFIED | DELETED | REBASELINED | REMOVED
    old_hash   - hash before the event  (None for ADDED events)
    new_hash   - hash after the event   (None for DELETED events)
    """

    __tablename__ = "event_log"

    id         = db.Column(db.Integer, primary_key=True)
    filepath   = db.Column(db.Text, nullable=False)
    event_type = db.Column(db.Text, nullable=False)
    old_hash   = db.Column(db.Text, nullable=True)
    new_hash   = db.Column(db.Text, nullable=True)
    timestamp  = db.Column(db.DateTime, default=_utcnow)

    def to_dict(self):
        """Return a plain dict so Flask can serialize this to JSON."""
        return {
            "id":         self.id,
            "filepath":   self.filepath,
            "event_type": self.event_type,
            "old_hash":   self.old_hash,
            "new_hash":   self.new_hash,
            "timestamp":  self.timestamp.strftime("%Y-%m-%d %H:%M:%S") if self.timestamp else None,
        }
