/*
  main.js
  -------
  Client-side JavaScript for the FIMS dashboard and logs page.

  Key responsibilities:
    1. Fetch /api/status and render the monitored-files table.
    2. Fetch /api/logs   and render the event log table.
    3. Auto-refresh the dashboard every 10 seconds.
    4. Handle "Add File", "Scan Now", "Remove", and "Re-baseline" actions.

  No external JS libraries are required (plain Fetch API + Bootstrap 5).
*/

// ============================================================
// Auto-refresh: reload the files table every 10 seconds
// only when we are on the dashboard page.
// ============================================================
document.addEventListener("DOMContentLoaded", () => {
  if (document.getElementById("filesTableBody")) {
    // Dashboard page
    loadStatus();                           // initial load
    setInterval(loadStatus, 10000);         // then every 10 s
  }
});

// ============================================================
// 1. Load monitored files from /api/status
// ============================================================
async function loadStatus() {
  try {
    const response = await fetch("/api/status");
    const files    = await response.json();
    renderFilesTable(files);
    renderSummaryCards(files);
    updateRefreshTimestamp();
  } catch (err) {
    console.error("Failed to load status:", err);
  }
}

// ============================================================
// 2. Render the files table rows
// ============================================================
function renderFilesTable(files) {
  const tbody = document.getElementById("filesTableBody");
  if (!tbody) return;

  if (files.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="text-center text-muted py-4">
          No files are being monitored yet. Add one above.
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = files.map(f => `
    <tr class="${rowClass(f.status)}">
      <td title="${escHtml(f.filepath)}">
        <i class="bi bi-file-earmark-text me-1"></i>
        <strong>${escHtml(f.filename)}</strong>
        <br>
        <small class="text-muted">${escHtml(shortenPath(f.filepath))}</small>
      </td>
      <td>
        <span class="badge ${badgeClass(f.status)}">${escHtml(f.status)}</span>
      </td>
      <td class="hash-cell">${escHtml(f.baseline_hash ? f.baseline_hash.substring(0, 16) + '…' : '—')}</td>
      <td class="hash-cell">${escHtml(f.current_hash  ? f.current_hash.substring(0, 16)  + '…' : '—')}</td>
      <td class="text-muted small">${escHtml(f.last_checked || 'Not scanned yet')}</td>
      <td class="text-center">
        <button
          class="btn btn-sm btn-outline-warning me-1"
          title="Accept current hash as new baseline"
          onclick="rebaseline(${f.id})"
          ${f.status === 'OK' ? 'disabled' : ''}
        >
          <i class="bi bi-arrow-repeat"></i>
        </button>
        <button
          class="btn btn-sm btn-outline-danger"
          title="Remove from watchlist"
          onclick="removeFile(${f.id})"
        >
          <i class="bi bi-trash"></i>
        </button>
      </td>
    </tr>
  `).join("");
}

// ============================================================
// 3. Render summary count cards
// ============================================================
function renderSummaryCards(files) {
  const total    = files.length;
  const ok       = files.filter(f => f.status === "OK").length;
  const modified = files.filter(f => f.status === "MODIFIED").length;
  const deleted  = files.filter(f => f.status === "DELETED").length;

  document.getElementById("countTotal")    && (document.getElementById("countTotal").textContent    = total);
  document.getElementById("countOK")       && (document.getElementById("countOK").textContent       = ok);
  document.getElementById("countModified") && (document.getElementById("countModified").textContent = modified);
  document.getElementById("countDeleted")  && (document.getElementById("countDeleted").textContent  = deleted);
}

// ============================================================
// 4. Add a file to the watchlist
// ============================================================
async function addFile() {
  const input   = document.getElementById("filepathInput");
  const alertEl = document.getElementById("addAlert");
  const filepath = input.value.trim();

  if (!filepath) {
    showAlert(alertEl, "Please enter a file path.", "warning");
    return;
  }

  try {
    const res  = await fetch("/api/add-file", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ filepath }),
    });
    const data = await res.json();

    if (data.success) {
      showAlert(alertEl, data.message, "success");
      input.value = "";
      loadStatus();
    } else {
      showAlert(alertEl, data.message, "danger");
    }
  } catch (err) {
    showAlert(alertEl, "Network error. Is the server running?", "danger");
  }
}

// Allow pressing Enter in the filepath input to add the file
document.addEventListener("DOMContentLoaded", () => {
  const input = document.getElementById("filepathInput");
  if (input) {
    input.addEventListener("keydown", e => {
      if (e.key === "Enter") addFile();
    });
  }
});

// ============================================================
// 5. Remove a file from the watchlist
// ============================================================
async function removeFile(fileId) {
  if (!confirm("Remove this file from the watchlist?")) return;

  try {
    const res  = await fetch(`/api/remove-file/${fileId}`, { method: "POST" });
    const data = await res.json();

    if (data.success) loadStatus();
    else alert("Error: " + data.message);
  } catch (err) {
    alert("Network error.");
  }
}

// ============================================================
// 6. Re-baseline a file (accept its current state as trusted)
// ============================================================
async function rebaseline(fileId) {
  if (!confirm("Accept the current hash as the new baseline? This will clear the MODIFIED alert.")) return;

  try {
    const res  = await fetch(`/api/rebaseline/${fileId}`, { method: "POST" });
    const data = await res.json();

    if (data.success) loadStatus();
    else alert("Error: " + data.message);
  } catch (err) {
    alert("Network error.");
  }
}

// ============================================================
// 7. Trigger an immediate scan
// ============================================================
async function scanNow() {
  const btn     = document.getElementById("scanNowBtn");
  const alertEl = document.getElementById("scanAlert");

  // Show a spinner while the scan runs
  btn.disabled  = true;
  btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Scanning…';

  try {
    const res  = await fetch("/api/scan-now", { method: "POST" });
    const data = await res.json();
    showAlert(alertEl, data.message, "success");
    loadStatus();
  } catch (err) {
    showAlert(alertEl, "Scan failed. Network error.", "danger");
  } finally {
    btn.disabled  = false;
    btn.innerHTML = '<i class="bi bi-search"></i> Scan Now';
  }
}

// ============================================================
// 8. Load event logs (used on the logs page)
// ============================================================
async function loadLogs() {
  const tbody = document.getElementById("logsTableBody");
  if (!tbody) return;

  try {
    const res    = await fetch("/api/logs");
    const logs   = await res.json();

    if (logs.length === 0) {
      tbody.innerHTML = `
        <tr><td colspan="6" class="text-center text-muted py-4">No events recorded yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = logs.map((log, idx) => `
      <tr>
        <td class="text-muted small">${log.id}</td>
        <td class="small">${escHtml(log.timestamp)}</td>
        <td><span class="badge ${eventBadgeClass(log.event_type)}">${escHtml(log.event_type)}</span></td>
        <td class="small" title="${escHtml(log.filepath)}">${escHtml(shortenPath(log.filepath))}</td>
        <td class="hash-cell">${escHtml(log.old_hash ? log.old_hash.substring(0,16) + '…' : '—')}</td>
        <td class="hash-cell">${escHtml(log.new_hash ? log.new_hash.substring(0,16) + '…' : '—')}</td>
      </tr>
    `).join("");
  } catch (err) {
    tbody.innerHTML = `
      <tr><td colspan="6" class="text-center text-danger py-4">Failed to load logs.</td></tr>`;
  }
}

// ============================================================
// Helper: show a Bootstrap alert message in an element
// ============================================================
function showAlert(el, message, type) {
  el.textContent = message;
  el.className   = `alert alert-${type}`;
  el.classList.remove("d-none");
  // Auto-hide after 5 seconds
  setTimeout(() => el.classList.add("d-none"), 5000);
}

// ============================================================
// Helper: Bootstrap badge class based on file status
// ============================================================
function badgeClass(status) {
  const map = {
    OK:       "bg-success",
    MODIFIED: "bg-danger",
    DELETED:  "bg-warning text-dark",
  };
  return map[status] || "bg-secondary";
}

// ============================================================
// Helper: Bootstrap badge class for event types
// ============================================================
function eventBadgeClass(eventType) {
  const map = {
    ADDED:       "bg-primary",
    MODIFIED:    "bg-danger",
    DELETED:     "bg-warning text-dark",
    REBASELINED: "bg-info text-dark",
    RESTORED:    "bg-success",
    REMOVED:     "bg-secondary",
  };
  return map[eventType] || "bg-secondary";
}

// ============================================================
// Helper: row highlight class based on status
// ============================================================
function rowClass(status) {
  if (status === "MODIFIED") return "table-danger";
  if (status === "DELETED")  return "table-warning";
  return "";
}

// ============================================================
// Helper: shorten long paths for display
// ============================================================
function shortenPath(path, max = 55) {
  if (!path || path.length <= max) return path;
  return "…" + path.slice(-(max - 1));
}

// ============================================================
// Helper: escape HTML to prevent XSS from file paths
// ============================================================
function escHtml(str) {
  if (str == null) return "—";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ============================================================
// Helper: show last refresh time in the dashboard header
// ============================================================
function updateRefreshTimestamp() {
  const el = document.getElementById("lastRefresh");
  if (!el) return;
  const now = new Date().toLocaleTimeString();
  el.textContent = `Last refreshed: ${now}`;
}
