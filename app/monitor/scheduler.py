"""
app/monitor/scheduler.py
------------------------
Sets up APScheduler to run scan_all_files() in the background at the
interval defined in config.py (default: every 30 seconds).

APScheduler runs in a separate thread, so we pass the Flask app object
into scan_all_files() so it can push its own application context.

The scheduler instance is returned by start_scheduler() so the caller
can shut it down cleanly (important for tests and for clean server exit).
Using replace_existing=True on the job prevents duplicate job registration
if start_scheduler() is somehow called twice on the same scheduler.
"""

from apscheduler.schedulers.background import BackgroundScheduler
from app.monitor.scanner import scan_all_files


def start_scheduler(app):
    """
    Create a BackgroundScheduler, register the scan job, start it, and
    return the scheduler instance.

    Args:
        app: The Flask application instance.  Passed to scan_all_files()
             so the job thread can push its own application context.

    Returns:
        BackgroundScheduler: The running scheduler instance.
        Callers should retain this reference to call shutdown() when needed.
    """
    interval = app.config.get("SCAN_INTERVAL_SECONDS", 30)

    scheduler = BackgroundScheduler()
    scheduler.add_job(
        func=scan_all_files,
        args=[app],
        trigger="interval",
        seconds=interval,
        id="file_scan_job",
        replace_existing=True,   # prevents duplicate jobs if called again
    )
    scheduler.start()
    print(f"[Scheduler] Auto-scan every {interval} seconds.")
    return scheduler             # return instance so callers can shut down cleanly
