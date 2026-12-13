# Implementation Tasks
## File Integrity Monitoring System (FIMS)

Each task below is a self-contained step you can complete and verify before moving to the next.

---

## Phase 1 — Project Setup

### Task 1.1 – Set up the Python environment
- [ ] Install Python 3.10 or later from https://python.org
- [ ] Open a terminal in the project root folder
- [ ] Create a virtual environment: `python -m venv venv`
- [ ] Activate it:
  - Windows: `venv\Scripts\activate`
  - Linux/Mac: `source venv/bin/activate`
- [ ] Install dependencies: `pip install -r requirements.txt`
- **Verify:** `pip list` shows Flask, Flask-SQLAlchemy, and APScheduler.

### Task 1.2 – Run the app for the first time
- [ ] With the venv active, run: `python run.py`
- [ ] Open `http://127.0.0.1:5000` in a browser.
- **Verify:** The dashboard page loads without errors.

---

## Phase 2 — Core Functionality

### Task 2.1 – Add a file to the watchlist
- [ ] In the dashboard, paste the absolute path to `monitored_files/sample1.txt`.
- [ ] Click **Add**.
- **Verify:** The file appears in the table with status **OK**.

### Task 2.2 – Verify baseline hash storage
- [ ] Open `app/database/fims.db` with DB Browser for SQLite (free tool).
- [ ] Inspect the `monitored_file` table.
- **Verify:** One row exists with a 64-character `baseline_hash` value.

### Task 2.3 – Trigger a manual scan
- [ ] Click **Scan Now** on the dashboard.
- **Verify:** Status remains **OK**; `last_checked` timestamp updates.

### Task 2.4 – Simulate file tampering
- [ ] Open `monitored_files/sample1.txt` in any text editor and add a line.
- [ ] Save the file.
- [ ] Click **Scan Now** in the dashboard.
- **Verify:** Status changes to **MODIFIED** (row turns red).

### Task 2.5 – Verify event log entry
- [ ] Navigate to the **Event Logs** page.
- **Verify:** A `MODIFIED` event appears with the old and new hashes.

### Task 2.6 – Re-baseline a file
- [ ] On the dashboard, click the **Re-baseline** button (⟳ icon) for the modified file.
- **Verify:** Status returns to **OK**; a `REBASELINED` event appears in the logs.

### Task 2.7 – Simulate file deletion
- [ ] Delete `monitored_files/sample2.txt` from disk (move it to Recycle Bin).
  > Make sure you added sample2.txt to the watchlist first (Task 2.1 style).
- [ ] Click **Scan Now**.
- **Verify:** Status changes to **DELETED** (row turns yellow).

### Task 2.8 – Remove a file from the watchlist
- [ ] Click the **Remove** (🗑) button for any file.
- **Verify:** The file disappears from the table; a `REMOVED` event is logged.

---

## Phase 3 — Automatic Scanning

### Task 3.1 – Verify background scheduler
- [ ] Keep the app running and modify `monitored_files/sample1.txt`.
- [ ] Wait 30 seconds (the default scan interval in `config.py`).
- **Verify:** Status changes to **MODIFIED** without clicking Scan Now.

### Task 3.2 – Change the scan interval
- [ ] Open `config.py` and change `SCAN_INTERVAL_SECONDS = 30` to `10`.
- [ ] Restart the app.
- **Verify:** Changes are detected within 10 seconds of modifying a file.

---

## Phase 4 — Testing

### Task 4.1 – Run unit tests
- [ ] With the venv active, run: `python -m pytest tests/ -v`
- **Verify:** All 7 tests pass with no errors.

### Task 4.2 – Review test coverage
- [ ] Read `tests/test_scanner.py` and understand what each test checks.
- [ ] (Optional) Add a test for a file you cannot read (simulate PermissionError).

---

## Phase 5 — Documentation & Submission

### Task 5.1 – Review all documents
- [ ] Read `docs/requirements_document.md` – understand what the system must do.
- [ ] Read `docs/design_document.md` – understand how it is structured.

### Task 5.2 – Prepare a demo
- [ ] Be ready to demonstrate: add file → scan → tamper → scan → rebaseline → logs.
- [ ] Explain what SHA-256 is and why hashes change when file content changes.

### Task 5.3 – (Optional) Extend the project
Ideas to earn extra marks:
- Add email alerts when a MODIFIED event is detected (use Python `smtplib`).
- Add a directory watcher that monitors all files in a folder automatically.
- Export the event log to a CSV file.
- Add login authentication with Flask-Login.
