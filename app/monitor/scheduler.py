"""
app/monitor/scheduler.py
------------------------
Sets up APScheduler to run scan_all_files() in the background
at the interval defined in config.py (default: every 30 seconds).

APScheduler runs in a separate thread, so we pass the Flask app object
into scan_all_files() so it can push its own application context.
"""

from apscheduler.schedulers.background import BackgroundScheduler
from app.monitor.scanner import scan_all_files


def start_scheduler(app):
    """
    Create a background scheduler and add the scan job.

    Args:
        app: The Flask application instance (needed for app context in the job).
    """
    interval = app.config.get("SCAN_INTERVAL_SECONDS", 30)

    scheduler = BackgroundScheduler()
    scheduler.add_job(
        func=scan_all_files,       # Function to call
        args=[app],                # Pass the Flask app so it can push its context
        trigger="interval",        # Run repeatedly on a fixed interval
        seconds=interval,
        id="file_scan_job",
        replace_existing=True,
    )
    scheduler.start()
    print(f"[Scheduler] Auto-scan every {interval} seconds.")
