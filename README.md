# 🛡️ File Integrity Monitoring System (FIMS)

A beginner-friendly cybersecurity project built for B.Tech 2nd Year.  
FIMS uses **SHA-256 hashing** to detect unauthorized changes to local files and displays alerts through a live web dashboard.

> **Core concept:** Every file has a unique SHA-256 fingerprint. If even one byte changes, the fingerprint changes — making tampering impossible to hide.

---

## 📸 Features

| Feature | Description |
|---|---|
| **SHA-256 Baseline** | Hashes each file when it is added and stores it as the trusted baseline |
| **Live Dashboard** | Web UI that auto-refreshes every 10 seconds with current file status |
| **Auto Scanner** | Background thread scans all monitored files on a configurable interval |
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
│   │   ├── scanner.py            # SHA-256 hashing and scan logic  ← core
│   │   └── scheduler.py          # APScheduler background thread
│   │
│   ├── utils/
│   │   └── helpers.py            # Shared utility functions
│   │
│   ├── database/                 # SQLite database created here at runtime
│   ├── templates/                # Jinja2 HTML templates
│   └── static/                   # CSS and JavaScript
│
├── monitored_files/              # Safe demo files for testing
│   ├── sample1.txt
│   └── sample2.txt
│
├── tests/
│   └── test_scanner.py           # Unit tests (7 tests, all passing ✅)
│
└── docs/
    ├── requirements_document.md  # Functional and non-functional requirements
    ├── design_document.md        # Architecture, DB schema, route table
    └── implementation_tasks.md   # Step-by-step build and demo checklist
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
| Testing | pytest |

---

## 🚀 Installation and Setup

### 1. Prerequisites

- Python 3.10 or later — download from [python.org](https://www.python.org/downloads/)
- Git — download from [git-scm.com](https://git-scm.com/)

### 2. Clone the repository

```bash
git clone https://github.com/YOUR_USERNAME/file-integrity-monitor.git
cd file-integrity-monitor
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

**Production only:**
```bash
pip install -r requirements.txt
```

**Development + testing (recommended):**
```bash
pip install -r requirements-dev.txt
```

### 5. Configure environment variables

```bash
# Windows
copy .env.example .env

# Linux / macOS
cp .env.example .env
```

Open `.env` in any text editor and set a strong `SECRET_KEY`:
```
SECRET_KEY=your-long-random-secret-key-here
FIMS_SCAN_INTERVAL=30
FIMS_DEBUG=false
```

> Generate a strong key: `python -c "import secrets; print(secrets.token_hex(32))"`

---

## ▶️ Running the Application

```bash
python run.py
```

Open your browser and go to: **http://127.0.0.1:5000**

The SQLite database (`app/database/fims.db`) is created automatically on first run.

---

## 🧪 Usage Guide

### Add a file to the watchlist
1. Open the dashboard at `http://127.0.0.1:5000`
2. Paste the **absolute path** to any local file into the input box
3. Click **Add** — the file appears with status `OK` and its baseline hash is captured

> **Quick test:** Use the included demo files.  
> Windows: `C:\Users\YourName\path-to-project\monitored_files\sample1.txt`

### Simulate tampering
1. Add `monitored_files/sample1.txt` to the watchlist
2. Open `sample1.txt` in any text editor and change something
3. Click **Scan Now** — status changes to `MODIFIED` (row turns red)
4. Navigate to **Event Logs** — a `MODIFIED` event appears with old and new hashes

### Re-baseline a file
If a modification was intentional, click the **⟳** button to accept the new hash as the trusted baseline. Status returns to `OK`.

### Auto-scan interval
The app scans all files automatically every **30 seconds** by default.  
Change `FIMS_SCAN_INTERVAL` in your `.env` file to adjust this.

---

## 🧪 Running the Tests

```bash
# Run all tests with verbose output
python -m pytest tests/ -v

# Run tests with a coverage report
python -m pytest tests/ -v --cov=app --cov-report=term-missing
```

Expected output:
```
tests/test_scanner.py::TestComputeHash::test_known_content               PASSED
tests/test_scanner.py::TestComputeHash::test_returns_string_of_64_chars  PASSED
tests/test_scanner.py::TestComputeHash::test_different_files_different_hashes PASSED
tests/test_scanner.py::TestComputeHash::test_same_content_same_hash      PASSED
tests/test_scanner.py::TestComputeHash::test_missing_file_returns_none   PASSED
tests/test_scanner.py::TestComputeHash::test_empty_file                  PASSED
tests/test_scanner.py::TestComputeHash::test_hash_changes_after_modification PASSED

7 passed in 2.xx s
```

---

## 🔌 API Reference

The dashboard uses these JSON endpoints internally. You can also call them with `curl` or Postman.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/status` | List all monitored files and their status |
| `GET` | `/api/logs` | List the 100 most recent events |
| `POST` | `/api/add-file` | Add a file `{"filepath": "/abs/path"}` |
| `POST` | `/api/remove-file/<id>` | Remove a file from the watchlist |
| `POST` | `/api/rebaseline/<id>` | Accept current hash as new baseline |
| `POST` | `/api/scan-now` | Trigger an immediate scan |

---

## 🔐 Security Notes

- `SECRET_KEY` is never stored in source code — it is read from your `.env` file
- The `.env` file is listed in `.gitignore` and will never be committed
- All database queries use SQLAlchemy ORM (parameterized — no SQL injection risk)
- The app binds to `127.0.0.1` only — it is not reachable from other machines
- File paths are validated before any database write

---

## 📚 Cybersecurity Concepts Demonstrated

| Concept | Implementation |
|---|---|
| **SHA-256 hashing** | `app/monitor/scanner.py` → `compute_hash()` |
| **Tamper detection** | Baseline vs. current hash comparison in `scan_all_files()` |
| **Avalanche effect** | A one-byte change produces a completely different 64-char hash |
| **Audit trail / non-repudiation** | Every event written to `event_log` with timestamp |
| **Principle of least privilege** | App runs without admin rights, binds to localhost only |
| **Secure configuration** | Secrets in environment variables, never in source code |
| **Input validation** | File paths validated before any database write |
| **SQL injection prevention** | SQLAlchemy ORM throughout |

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
