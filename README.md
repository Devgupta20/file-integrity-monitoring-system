# 🛡️ File Integrity Monitoring System (FIMS)

A beginner-friendly cybersecurity project built for B.Tech 2nd Year.  
FIMS uses **SHA-256 hashing** to detect unauthorized changes to local files and displays alerts through a live web dashboard.

> **Core concept:** Every file has a unique SHA-256 fingerprint. If even one byte changes, the fingerprint changes — making tampering impossible to hide.

---

## 📸 Features

| Feature | Description |
|---|---|
| **SHA-256 Baseline** | Hashes each file when it is added and stores it as the trusted baseline |
| **Authorized Root** | Only files inside the configured `MONITOR_ROOT` directory can be monitored |
| **Live Dashboard** | Web UI that auto-refreshes every 10 seconds with current file status |
| **Auto Scanner** | Background APScheduler thread scans all monitored files on a configurable interval |
| **Manual Scan** | "Scan Now" button for instant, on-demand integrity checks |
| **Tamper Detection** | Flags files as `MODIFIED` when their hash deviates from the baseline |
| **Deletion Detection** | Flags files as `DELETED` when they disappear from disk |
| **Re-baseline** | Accept a file's new state as trusted (clears the alert) |
| **Event Log** | Full audit trail of every integrity event with timestamps |
| **Secure Config** | Secret key and settings loaded from environment variables via `.env` |

---

## 🗂️ Project Structure

```
College Project/
├── run.py                        # Entry point — start the app here
├── config.py                     # All configuration (reads from .env)
├── requirements.txt              # Production dependencies
├── requirements-dev.txt          # Development + testing dependencies
├── .env.example                  # Template for your .env secrets file
│
├── app/
│   ├── __init__.py               # Flask app factory
│   ├── models.py                 # Database models (MonitoredFile, EventLog)
│   ├── routes.py                 # All URL routes (pages + JSON API)
│   │
│   ├── monitor/
│   │   ├── scanner.py            # validate_path(), SHA-256 hashing, scan logic
│   │   └── scheduler.py          # APScheduler background thread
│   │
│   ├── utils/
│   │   └── helpers.py            # Shared utility functions
│   │
│   ├── database/                 # SQLite database created here at runtime
│   ├── templates/                # Jinja2 HTML templates
│   └── static/                   # CSS and JavaScript
│
├── monitored_files/              # Default MONITOR_ROOT — safe demo files
│   ├── sample1.txt
│   └── sample2.txt
│
├── tests/
│   ├── conftest.py               # Shared fixtures: app, client, authorized_file
│   ├── test_scanner.py           # SHA-256 unit tests (7 tests)
│   ├── test_integration.py       # Integration tests (89 tests, 15 classes)
│   ├── test_security.py          # Security tests (34 tests, 2 skipped on Windows)
│   └── test_advanced.py          # DB persistence + live scheduler tests (4 tests)
│
└── docs/
    ├── requirements_document.md  # Functional and non-functional requirements
    ├── design_document.md        # Architecture, DB schema, route table
    ├── implementation_tasks.md   # Step-by-step build and demo checklist
    └── testing_guide.md          # Manual testing and SHA-256 verification guide
```

---

## ⚙️ Technology Stack

| Layer | Technology |
|---|---|
| Backend | Python 3.10+, Flask 3.0 |
| Database | SQLite via Flask-SQLAlchemy |
| Background jobs | APScheduler 3.10 |
| Frontend | HTML5, Bootstrap 5, vanilla JavaScript (Fetch API) |
| Hashing | Python `hashlib` — SHA-256 |
| Path security | Python `pathlib` — `Path.resolve()` for canonical path comparison |
| Testing | pytest, pytest-cov |

---

## 🚀 Installation and Setup

### 1. Prerequisites

- Python 3.10 or later — [python.org](https://www.python.org/downloads/)
- Git — [git-scm.com](https://git-scm.com/)

### 2. Clone the repository

```bash
git clone https://github.com/Devgupta20/file-integrity-monitoring-system.git
cd "file-integrity-monitoring-system"
```

### 3. Create and activate a virtual environment

```bash
# Windows
python -m venv venv
venv\Scripts\activate

# Linux / macOS
python3 -m venv venv
source venv/bin/activate
```

### 4. Install dependencies

**Development + testing (recommended):**
```bash
pip install -r requirements-dev.txt
```

**Production only:**
```bash
pip install -r requirements.txt
```

### 5. Configure environment variables

```bash
# Windows
copy .env.example .env

# Linux / macOS
cp .env.example .env
```

Open `.env` and set your values:
```ini
SECRET_KEY=your-long-random-secret-key-here
FIMS_SCAN_INTERVAL=30
FIMS_DEBUG=false

# Optional: change the authorized monitoring directory
# FIMS_MONITOR_ROOT=C:\Users\YourName\files_to_monitor
```

> Generate a strong key: `python -c "import secrets; print(secrets.token_hex(32))"`

---

## ▶️ Running the Application

```bash
python run.py
```

Open **http://127.0.0.1:5000** in your browser.

The SQLite database (`app/database/fims.db`) is created automatically on first run.

> The app binds to `127.0.0.1` only — it is not reachable from other machines on the network.

---

## 🔒 Authorized Monitoring Directory (MONITOR_ROOT)

FIMS restricts file monitoring to a single authorized directory tree.

**Default:** `monitored_files/` inside the project folder.  
**Override:** Set `FIMS_MONITOR_ROOT` in your `.env` file.

```ini
FIMS_MONITOR_ROOT=C:\Users\YourName\Documents\files_to_monitor
```

Attempting to monitor a file outside this directory returns:
```json
{ "success": false, "message": "Access denied: file is outside the authorised monitoring directory." }
```

**What this prevents:**
- Directory traversal attacks (`../../windows/system32/...`)
- Monitoring of OS system files or other users' files  
- Symlink and Windows junction escapes pointing outside the authorized root
- Any disk read of an unauthorized path (hashing is never attempted)

See `docs/testing_guide.md` for step-by-step demo instructions.

---

## 🧪 Running the Tests

```bash
# Run all tests with verbose output
python -m pytest tests/ -v

# Run with coverage report
python -m pytest tests/ -v --cov=app --cov-report=term-missing
```

**Verified results (feature/integrity-testing branch):**

```
tests/test_advanced.py        4 passed   (DB persistence + live scheduler)
tests/test_integration.py    89 passed   (14 test classes)
tests/test_scanner.py         7 passed   (SHA-256 unit tests — original suite)
tests/test_security.py       36 passed, 2 skipped
                             -----------------------------------------
TOTAL                       136 passed, 2 skipped, 0 failed

Coverage: 91% of app/ source code
  app/__init__.py          100%
  app/models.py            100%
  app/monitor/scanner.py    91%
  app/monitor/scheduler.py 100%
  app/routes.py             97%
  app/utils/helpers.py       0%  (utility functions not yet used by any route)
```

The 2 skipped tests require symlink creation privileges not available on
standard Windows. They pass on Linux and macOS.

---

## 🔌 API Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/status` | List all monitored files and their status |
| `GET` | `/api/logs` | List the 100 most recent events |
| `POST` | `/api/add-file` | Add a file `{"filepath": "/abs/path"}` (must be inside MONITOR_ROOT) |
| `POST` | `/api/remove-file/<id>` | Remove a file from the watchlist |
| `POST` | `/api/rebaseline/<id>` | Accept current hash as new baseline |
| `POST` | `/api/scan-now` | Trigger an immediate scan |

---

## 🔐 Security Notes

| Protection | Implementation |
|---|---|
| **Authorized root enforcement** | `validate_path()` in `scanner.py` — uses `pathlib.resolve()` to canonicalise before checking |
| **Directory traversal blocked** | `Path.resolve()` collapses `../../..` before the MONITOR_ROOT prefix check |
| **Symlink escape blocked** | `resolve()` follows symlinks to their real target before checking |
| **SECRET_KEY** | Never in source code — read from `.env` via `os.environ` |
| **SQL injection** | SQLAlchemy ORM (parameterized queries) throughout |
| **Localhost only** | App binds to `127.0.0.1` — not network-accessible |
| **No admin rights needed** | App runs as the current user, reads only files in MONITOR_ROOT |

---

## 📚 Cybersecurity Concepts Demonstrated

| Concept | Implementation |
|---|---|
| **SHA-256 hashing** | `compute_hash()` in `scanner.py` |
| **Tamper detection** | Baseline vs. current hash comparison in `scan_all_files()` |
| **Avalanche effect** | A one-byte change produces a completely different 64-char hash |
| **Audit trail / non-repudiation** | Every event written to `event_log` with timestamp |
| **Principle of least privilege** | Localhost binding, no admin rights, files restricted to MONITOR_ROOT |
| **Secure configuration** | Secrets in environment variables, never in source code |
| **Input validation** | `validate_path()` checks before any disk I/O |
| **Path canonicalization** | `pathlib.Path.resolve()` before authorization check |

---

## 🗺️ Roadmap (Optional Extensions)

- [ ] Email alerts on `MODIFIED` or `DELETED` events (`smtplib`)
- [ ] Directory watcher — monitor all files in a folder automatically
- [ ] CSV export for the event log
- [ ] User authentication with Flask-Login
- [ ] Docker container for easy deployment

---

## 📄 License

This project is for educational purposes.  
Free to use, modify, and extend for academic work.

---

*B.Tech Cybersecurity — 2nd Year College Project*
