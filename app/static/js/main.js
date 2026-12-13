/*
  main.js — FileGuard Cybersecurity Dashboard
  =============================================
  Client-side logic for the FileGuard UI.

  SAFETY RULES
  ------------
  - ALL user-supplied strings (file paths, hashes, filenames) are inserted
    into the DOM using textContent or setAttr helpers — never innerHTML with
    raw data.  The escHtml() function is used only for HTML attribute values
    when absolutely necessary.
  - API data is treated as untrusted.  No eval(), no innerHTML with data.
  - Charts use only numeric counts derived from the API, never raw strings.

  MODULE STRUCTURE
  ----------------
  1.  State and constants
  2.  Sidebar / layout
  3.  Toast notifications
  4.  API helpers
  5.  Dashboard page
  6.  Files page
  7.  Logs page
  8.  Shared utilities
*/


/* ============================================================
   1. State
   ============================================================ */
let _allFiles     = [];   // cached /api/status result
let _allLogs      = [];   // cached /api/logs result
let _monitorRoot  = "";   // from /api/config
let _donutChart   = null; // Chart.js instances
let _activityChart = null;
let _pendingAction = null; // { type, id } for confirm dialog
let _refreshTimer  = null;


/* ============================================================
   2. Sidebar / layout
   ============================================================ */
document.addEventListener("DOMContentLoaded", () => {
  // Sidebar collapse toggle (desktop)
  const sidebar   = document.getElementById("sidebar");
  const toggleBtn = document.getElementById("sidebarToggleBtn");
  if (sidebar && toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      sidebar.classList.toggle("collapsed");
      localStorage.setItem("fg_sidebar_collapsed", sidebar.classList.contains("collapsed"));
    });
    // Restore previous state
    if (localStorage.getItem("fg_sidebar_collapsed") === "true") {
      sidebar.classList.add("collapsed");
    }
  }

  // Mobile menu
  const mobileBtn  = document.getElementById("mobileMenuBtn");
  const backdrop   = document.getElementById("sidebarBackdrop");
  if (mobileBtn && backdrop) {
    mobileBtn.addEventListener("click", () => {
      sidebar.classList.add("mobile-open");
      backdrop.classList.add("visible");
    });
    backdrop.addEventListener("click", () => {
      sidebar.classList.remove("mobile-open");
      backdrop.classList.remove("visible");
    });
  }

  // Page-specific init
  const page = document.body.dataset.page || detectPage();
  if (page === "dashboard") initDashboard();
  if (page === "files")     initFiles();
  if (page === "logs")      initLogs();
});

function detectPage() {
  if (document.getElementById("donutChart"))   return "dashboard";
  if (document.getElementById("filesTable"))   return "files";
  if (document.getElementById("logsTable"))    return "logs";
  return "";
}


/* ============================================================
   3. Toast notifications
   ============================================================ */
function showToast(type, title, message, duration = 4000) {
  /*
    type: "success" | "error" | "warning" | "info"
    Safe: title and message are set via textContent only.
  */
  const icons = {
    success: "bi-check-circle-fill",
    error:   "bi-x-circle-fill",
    warning: "bi-exclamation-triangle-fill",
    info:    "bi-info-circle-fill",
  };

  const container = document.getElementById("toastContainer");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `fg-toast toast-${type}`;

  const icon = document.createElement("i");
  icon.className = `bi ${icons[type] || icons.info} toast-icon`;

  const body = document.createElement("div");
  body.className = "toast-body";

  const titleEl = document.createElement("div");
  titleEl.className = "toast-title";
  titleEl.textContent = title;         // safe: textContent

  const msgEl = document.createElement("div");
  msgEl.className = "toast-msg";
  msgEl.textContent = message;         // safe: textContent

  body.appendChild(titleEl);
  body.appendChild(msgEl);
  toast.appendChild(icon);
  toast.appendChild(body);
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add("toast-out");
    setTimeout(() => toast.remove(), 300);
  }, duration);
}


/* ============================================================
   4. API helpers
   ============================================================ */
async function apiFetch(url, options = {}) {
  const res = await fetch(url, options);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message || `HTTP ${res.status}`);
  }
  return res.json();
}

async function loadConfig() {
  try {
    const cfg = await apiFetch("/api/config");
    _monitorRoot = cfg.monitor_root || "";
    // Update all MONITOR_ROOT display elements safely
    document.querySelectorAll("#monitorRootDisplay, #addModalRoot").forEach(el => {
      el.textContent = _monitorRoot || "—";
    });
  } catch (_) { /* non-critical */ }
}

async function loadStatus() {
  _allFiles = await apiFetch("/api/status");
  return _allFiles;
}

async function loadLogs() {
  _allLogs = await apiFetch("/api/logs");
  return _allLogs;
}

/* Update topbar last-scan chip and status dot */
function updateTopbar(files) {
  const modified = files.filter(f => f.status === "MODIFIED").length;
  const deleted  = files.filter(f => f.status === "DELETED").length;
  const alerts   = modified + deleted;

  const dot  = document.getElementById("statusDot");
  const text = document.getElementById("statusText");
  if (dot && text) {
    if (alerts > 0) {
      dot.className  = "status-dot alert";
      text.textContent = `${alerts} Alert${alerts > 1 ? "s" : ""}`;
    } else {
      dot.className  = "status-dot";
      text.textContent = files.length > 0 ? "All Secure" : "Active";
    }
  }

  // Last scan time: take the most recent last_checked across all files
  const times = files
    .map(f => f.last_checked)
    .filter(Boolean)
    .sort()
    .reverse();
  const lastScanEl = document.getElementById("lastScanText");
  if (lastScanEl) {
    lastScanEl.textContent = times.length > 0 ? times[0] : "Not scanned yet";
  }
}


/* ============================================================
   5. Dashboard page
   ============================================================ */
function initDashboard() {
  loadConfig();
  refreshDashboard();
  _refreshTimer = setInterval(refreshDashboard, 10000);
}

async function refreshDashboard() {
  try {
    const [files, logs] = await Promise.all([loadStatus(), loadLogs()]);
    renderStatCards(files);
    renderDonutChart(files);
    renderActivityChart(logs);
    renderRecentEvents(logs);
    updateTopbar(files);
  } catch (err) {
    console.error("Dashboard refresh failed:", err);
  }
}

/* --- Stat cards --- */
function renderStatCards(files) {
  const total    = files.length;
  const ok       = files.filter(f => f.status === "OK").length;
  const modified = files.filter(f => f.status === "MODIFIED").length;
  const deleted  = files.filter(f => f.status === "DELETED").length;
  const pct      = total > 0 ? Math.round((ok / total) * 100) : 0;

  setText("countTotal",    total);
  setText("countOK",       ok);
  setText("countModified", modified);
  setText("countDeleted",  deleted);
  setText("integrityPct",  total > 0 ? pct + "%" : "—");

  const bar = document.getElementById("integrityBar");
  if (bar) bar.style.width = pct + "%";
}

/* --- Donut chart --- */
function renderDonutChart(files) {
  const canvas = document.getElementById("donutChart");
  if (!canvas || typeof Chart === "undefined") return;

  const ok       = files.filter(f => f.status === "OK").length;
  const modified = files.filter(f => f.status === "MODIFIED").length;
  const deleted  = files.filter(f => f.status === "DELETED").length;
  const total    = files.length;
  const pct      = total > 0 ? Math.round((ok / total) * 100) : 0;

  setText("donutPct", total > 0 ? pct + "%" : "—");

  const data = {
    labels:   ["Secure", "Modified", "Deleted"],
    datasets: [{
      data:            [ok, modified, deleted],
      backgroundColor: ["#22c55e", "#ef4444", "#f59e0b"],
      borderColor:     ["#22c55e", "#ef4444", "#f59e0b"],
      borderWidth:     2,
      hoverOffset:     4,
    }],
  };

  if (_donutChart) {
    _donutChart.data = data;
    _donutChart.update();
    return;
  }

  _donutChart = new Chart(canvas, {
    type: "doughnut",
    data,
    options: {
      cutout: "72%",
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => ` ${ctx.label}: ${ctx.parsed}`,
          },
        },
      },
    },
  });
}

/* --- Activity bar chart: event counts by type from last 100 logs --- */
function renderActivityChart(logs) {
  const canvas = document.getElementById("activityChart");
  if (!canvas || typeof Chart === "undefined") return;

  // Count events by type
  const counts = {};
  logs.forEach(e => { counts[e.event_type] = (counts[e.event_type] || 0) + 1; });

  const order  = ["ADDED", "MODIFIED", "DELETED", "RESTORED", "REBASELINED", "REMOVED"];
  const labels = order.filter(k => counts[k]);
  const values = labels.map(k => counts[k]);
  const colors = {
    ADDED:       "#3b82f6",
    MODIFIED:    "#ef4444",
    DELETED:     "#f59e0b",
    RESTORED:    "#10b981",
    REBASELINED: "#8b5cf6",
    REMOVED:     "#6b7280",
  };
  const bgColors = labels.map(k => colors[k] || "#64748b");

  const chartData = {
    labels,
    datasets: [{
      label:           "Events",
      data:            values,
      backgroundColor: bgColors.map(c => c + "99"),
      borderColor:     bgColors,
      borderWidth:     1,
      borderRadius:    4,
    }],
  };

  if (_activityChart) {
    _activityChart.data = chartData;
    _activityChart.update();
    return;
  }

  _activityChart = new Chart(canvas, {
    type: "bar",
    data: chartData,
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
      },
      scales: {
        x: {
          ticks: { color: "#64748b", font: { size: 11 } },
          grid:  { color: "#1a2d4f" },
        },
        y: {
          ticks: { color: "#64748b", stepSize: 1 },
          grid:  { color: "#1a2d4f" },
          beginAtZero: true,
        },
      },
    },
  });
}

/* --- Recent events list (top 6) --- */
function renderRecentEvents(logs) {
  const container = document.getElementById("recentEventsList");
  if (!container) return;

  if (logs.length === 0) {
    container.innerHTML = "";
    const es = emptyState("bi-clock", "No events yet", "Events appear after the first scan.");
    container.appendChild(es);
    return;
  }

  container.innerHTML = "";
  const recent = logs.slice(0, 6);
  recent.forEach(ev => {
    const item = document.createElement("div");
    item.className = "event-item";

    const dot = document.createElement("div");
    dot.className = `event-dot event-dot-${ev.event_type.toLowerCase()}`;

    const info = document.createElement("div");
    info.className = "event-info";
    info.style.flex = "1";
    info.style.minWidth = "0";

    const name = document.createElement("div");
    name.className = "event-name";
    // Safe: basename from path, displayed via textContent
    const parts = (ev.filepath || "").replace(/\\/g, "/").split("/");
    name.textContent = parts[parts.length - 1] || ev.filepath;

    const timeEl = document.createElement("div");
    timeEl.className = "event-time";
    timeEl.textContent = (ev.timestamp || "") + "  ·  " + ev.event_type;

    info.appendChild(name);
    info.appendChild(timeEl);
    item.appendChild(dot);
    item.appendChild(info);
    container.appendChild(item);
  });
}

/* Dashboard add-file (quick form in dashboard panel) */
async function addFile() {
  const input    = document.getElementById("filepathInput");
  const feedback = document.getElementById("addFeedback");
  if (!input) return;

  const filepath = input.value.trim();
  if (!filepath) {
    setFeedback(feedback, "warning", "Please enter a file path.");
    return;
  }

  try {
    const data = await apiFetch("/api/add-file", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ filepath }),
    });
    setFeedback(feedback, "success", data.message);
    input.value = "";
    refreshDashboard();
  } catch (err) {
    setFeedback(feedback, "error", err.message);
  }
}

/* Enter key in dashboard filepath input */
document.addEventListener("DOMContentLoaded", () => {
  const inp = document.getElementById("filepathInput");
  if (inp) inp.addEventListener("keydown", e => { if (e.key === "Enter") addFile(); });
});

/* Scan Now (shared by dashboard and files page) */
async function scanNow() {
  const btn = document.getElementById("scanNowBtn");
  if (btn) {
    btn.disabled = true;
    btn.classList.add("scanning");
    const orig = btn.innerHTML;
    btn.innerHTML = `<span class="spinner-border spinner-border-sm me-1" role="status"></span> Scanning…`;

    try {
      const data = await apiFetch("/api/scan-now", { method: "POST" });
      showToast("success", "Scan Complete", data.message);
      // Refresh whichever page we're on
      const page = detectPage();
      if (page === "dashboard") refreshDashboard();
      if (page === "files")     refreshFilesTable();
    } catch (err) {
      showToast("error", "Scan Failed", err.message);
    } finally {
      btn.disabled = false;
      btn.classList.remove("scanning");
      btn.innerHTML = orig;
    }
  }
}


/* ============================================================
   6. Files page
   ============================================================ */
function initFiles() {
  loadConfig();
  refreshFilesTable();
  _refreshTimer = setInterval(refreshFilesTable, 15000);

  // Enter key in modal input
  const inp = document.getElementById("modalFilepathInput");
  if (inp) inp.addEventListener("keydown", e => { if (e.key === "Enter") submitAddFile(); });

  // Close modals on backdrop click
  ["addModal", "detailModal", "confirmModal"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", e => { if (e.target === el) el.classList.remove("open"); });
  });
}

async function refreshFilesTable() {
  try {
    const files = await loadStatus();
    updateTopbar(files);
    _allFiles = files;
    applyFilters();
  } catch (err) {
    const tbody = document.getElementById("filesTableBody");
    if (tbody) {
      tbody.innerHTML = "";
      tbody.appendChild(errorRow(6, "Failed to load files: " + err.message));
    }
  }
}

function applyFilters() {
  const search = (document.getElementById("searchInput")?.value || "").toLowerCase();
  const status = document.getElementById("statusFilter")?.value || "";

  const filtered = _allFiles.filter(f => {
    const matchSearch = !search ||
      f.filename.toLowerCase().includes(search) ||
      f.filepath.toLowerCase().includes(search);
    const matchStatus = !status || f.status === status;
    return matchSearch && matchStatus;
  });

  renderFilesTable(filtered);

  const label = document.getElementById("fileCountLabel");
  if (label) label.textContent = `${filtered.length} of ${_allFiles.length} files`;
}

function renderFilesTable(files) {
  const tbody = document.getElementById("filesTableBody");
  if (!tbody) return;

  tbody.innerHTML = "";

  if (files.length === 0) {
    const es = emptyState("bi-shield", "No files found", "Add a file or adjust your search filters.");
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 6;
    td.appendChild(es);
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  files.forEach(f => {
    const tr = document.createElement("tr");
    if (f.status === "MODIFIED") tr.classList.add("row-modified");
    if (f.status === "DELETED")  tr.classList.add("row-deleted");

    // File cell
    const tdFile = document.createElement("td");
    const nameDiv = document.createElement("div");
    nameDiv.className = "file-name-cell";
    const nm = document.createElement("div");
    nm.className = "file-name";
    nm.textContent = f.filename;        // safe
    const pth = document.createElement("div");
    pth.className = "file-path";
    pth.textContent = shortenPath(f.filepath, 60);  // safe
    pth.title = f.filepath;
    nameDiv.appendChild(nm);
    nameDiv.appendChild(pth);
    tdFile.appendChild(nameDiv);

    // Status badge
    const tdStatus = document.createElement("td");
    tdStatus.appendChild(makeBadge(f.status));

    // Baseline hash
    const tdBase = document.createElement("td");
    tdBase.className = "hash-cell";
    tdBase.textContent = f.baseline_hash ? f.baseline_hash.substring(0, 12) + "…" : "—";

    // Current hash
    const tdCur = document.createElement("td");
    tdCur.className = "hash-cell";
    tdCur.textContent = f.current_hash ? f.current_hash.substring(0, 12) + "…" : "—";

    // Last checked
    const tdChk = document.createElement("td");
    tdChk.style.fontSize = "0.78rem";
    tdChk.style.color = "var(--fg-text-muted)";
    tdChk.textContent = f.last_checked || "Not scanned yet";

    // Actions
    const tdAct = document.createElement("td");
    tdAct.style.textAlign = "center";
    tdAct.style.whiteSpace = "nowrap";

    const detailBtn = makeBtn("outline", "bi-eye", "View Details", () => openDetailModal(f));
    const rebaseBtn = makeBtn("warning", "bi-arrow-repeat", "Re-baseline",
      () => promptConfirm("rebaseline", f.id,
        `Accept the current hash as the new trusted baseline for "${f.filename}"? This will clear the MODIFIED alert.`,
        "fg-btn-warning"),
      f.status === "OK" || f.status === "DELETED");

    const removeBtn = makeBtn("danger", "bi-trash", "Remove from monitoring",
      () => promptConfirm("remove", f.id,
        `Stop monitoring "${f.filename}"? The actual file on disk will NOT be deleted.`,
        "fg-btn-danger"));

    detailBtn.className += " fg-btn-sm me-1";
    rebaseBtn.className += " fg-btn-sm me-1";
    removeBtn.className += " fg-btn-sm";

    tdAct.appendChild(detailBtn);
    tdAct.appendChild(rebaseBtn);
    tdAct.appendChild(removeBtn);

    tr.appendChild(tdFile);
    tr.appendChild(tdStatus);
    tr.appendChild(tdBase);
    tr.appendChild(tdCur);
    tr.appendChild(tdChk);
    tr.appendChild(tdAct);
    tbody.appendChild(tr);
  });
}

/* ---- Add file modal ---- */
function openAddModal() {
  document.getElementById("modalFilepathInput").value = "";
  document.getElementById("addModalFeedback").textContent = "";
  document.getElementById("addModal")?.classList.add("open");
  setTimeout(() => document.getElementById("modalFilepathInput")?.focus(), 50);
}

function closeAddModal() {
  document.getElementById("addModal")?.classList.remove("open");
}

async function submitAddFile() {
  const input    = document.getElementById("modalFilepathInput");
  const feedback = document.getElementById("addModalFeedback");
  const filepath = input?.value.trim();

  if (!filepath) {
    setFeedback(feedback, "warning", "Please enter a file path.");
    return;
  }

  try {
    const data = await apiFetch("/api/add-file", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ filepath }),
    });
    showToast("success", "File Added", data.message);
    closeAddModal();
    refreshFilesTable();
  } catch (err) {
    setFeedback(feedback, "error", err.message);
  }
}

/* ---- Detail modal ---- */
function openDetailModal(f) {
  const content = document.getElementById("detailModalContent");
  const actions = document.getElementById("detailModalActions");
  if (!content || !actions) return;

  content.innerHTML = "";
  actions.innerHTML = "";

  const rows = [
    ["Filename",     f.filename],
    ["Full Path",    f.filepath],
    ["Status",       null],       // badge rendered separately
    ["Added At",     f.added_at || "—"],
    ["Last Checked", f.last_checked || "Not scanned yet"],
    ["Baseline Hash", f.baseline_hash || "—"],
    ["Current Hash",  f.current_hash  || "—"],
  ];

  rows.forEach(([label, value]) => {
    const row = document.createElement("div");
    row.className = "modal-detail-row";

    const lbl = document.createElement("span");
    lbl.className = "modal-detail-label";
    lbl.textContent = label;

    const val = document.createElement("div");
    val.className = "modal-detail-value";

    if (label === "Status") {
      val.appendChild(makeBadge(f.status));
    } else if (label === "Baseline Hash" || label === "Current Hash") {
      const hashWrap = document.createElement("div");
      hashWrap.style.display = "flex";
      hashWrap.style.alignItems = "center";
      hashWrap.style.gap = "6px";
      hashWrap.style.justifyContent = "flex-end";

      const hashSpan = document.createElement("span");
      hashSpan.className = "hash-full";
      hashSpan.style.fontSize = "0.70rem";
      hashSpan.textContent = value;   // safe

      const copyBtn = document.createElement("button");
      copyBtn.className = "copy-btn";
      copyBtn.title = "Copy hash";
      copyBtn.innerHTML = '<i class="bi bi-clipboard"></i>';
      copyBtn.setAttribute("data-hash", value);
      copyBtn.addEventListener("click", () => copyHash(value, copyBtn));

      hashWrap.appendChild(hashSpan);
      if (value !== "—") hashWrap.appendChild(copyBtn);
      val.appendChild(hashWrap);
    } else {
      val.textContent = value;        // safe
    }

    row.appendChild(lbl);
    row.appendChild(val);
    content.appendChild(row);
  });

  // Footer buttons
  const closeBtn = document.createElement("button");
  closeBtn.className = "fg-btn fg-btn-outline";
  closeBtn.textContent = "Close";
  closeBtn.addEventListener("click", closeDetailModal);

  if (f.status === "MODIFIED") {
    const rebaseBtn = document.createElement("button");
    rebaseBtn.className = "fg-btn fg-btn-warning";
    rebaseBtn.innerHTML = '<i class="bi bi-arrow-repeat me-1"></i> Re-baseline';
    rebaseBtn.addEventListener("click", () => {
      closeDetailModal();
      promptConfirm("rebaseline", f.id,
        `Accept the current hash as the new baseline for "${f.filename}"?`,
        "fg-btn-warning");
    });
    actions.appendChild(rebaseBtn);
  }

  actions.appendChild(closeBtn);
  document.getElementById("detailModal")?.classList.add("open");
}

function closeDetailModal() {
  document.getElementById("detailModal")?.classList.remove("open");
}

function copyHash(hash, btn) {
  if (!hash || hash === "—") return;
  navigator.clipboard.writeText(hash).then(() => {
    const orig = btn.innerHTML;
    btn.innerHTML = '<i class="bi bi-check2"></i>';
    btn.style.color = "var(--fg-ok)";
    setTimeout(() => {
      btn.innerHTML = orig;
      btn.style.color = "";
    }, 1500);
  }).catch(() => showToast("error", "Copy Failed", "Could not access clipboard."));
}

/* ---- Confirm dialog ---- */
function promptConfirm(type, id, message, btnClass) {
  _pendingAction = { type, id };
  const msg = document.getElementById("confirmMessage");
  const btn = document.getElementById("confirmOkBtn");
  if (msg) msg.textContent = message;   // safe
  if (btn) {
    btn.className = "fg-btn " + (btnClass || "fg-btn-primary");
    btn.textContent = type === "remove" ? "Remove" : "Re-baseline";
  }
  document.getElementById("confirmModal")?.classList.add("open");
}

function closeConfirmModal() {
  _pendingAction = null;
  document.getElementById("confirmModal")?.classList.remove("open");
}

async function confirmAction() {
  if (!_pendingAction) return;
  const { type, id } = _pendingAction;
  closeConfirmModal();

  try {
    const url  = type === "remove"
      ? `/api/remove-file/${id}`
      : `/api/rebaseline/${id}`;
    const data = await apiFetch(url, { method: "POST" });
    showToast("success", type === "remove" ? "Removed" : "Re-baselined", data.message);
    refreshFilesTable();
  } catch (err) {
    showToast("error", "Action Failed", err.message);
  }
}


/* ============================================================
   7. Logs page
   ============================================================ */
function initLogs() {
  refreshLogs();
}

async function refreshLogs() {
  const tbody = document.getElementById("logsTableBody");
  if (tbody) {
    tbody.innerHTML = "";
    tbody.appendChild(loadingRow(6));
  }

  try {
    await loadLogs();
    applyLogFilters();
  } catch (err) {
    if (tbody) {
      tbody.innerHTML = "";
      tbody.appendChild(errorRow(6, "Failed to load logs: " + err.message));
    }
  }
}

// Called by logs.html extra_js block and by Refresh button
async function loadLogs() {
  _allLogs = await apiFetch("/api/logs");
  applyLogFilters();
  return _allLogs;
}

function applyLogFilters() {
  const search = (document.getElementById("logSearch")?.value || "").toLowerCase();
  const type   = document.getElementById("logTypeFilter")?.value || "";

  const filtered = _allLogs.filter(e => {
    const matchSearch = !search ||
      (e.filepath || "").toLowerCase().includes(search);
    const matchType = !type || e.event_type === type;
    return matchSearch && matchType;
  });

  renderLogsTable(filtered);

  const label = document.getElementById("logCountLabel");
  if (label) label.textContent = `${filtered.length} of ${_allLogs.length} events`;
}

function renderLogsTable(logs) {
  const tbody = document.getElementById("logsTableBody");
  if (!tbody) return;

  tbody.innerHTML = "";

  if (logs.length === 0) {
    const es = emptyState("bi-journal-x", "No events found", "Events are recorded after the first scan.");
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 6;
    td.appendChild(es);
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  logs.forEach(ev => {
    const tr = document.createElement("tr");

    // ID
    const tdId = document.createElement("td");
    tdId.style.color    = "var(--fg-text-muted)";
    tdId.style.fontSize = "0.78rem";
    tdId.textContent = ev.id;

    // Timestamp
    const tdTs = document.createElement("td");
    tdTs.style.fontSize = "0.82rem";
    tdTs.textContent = ev.timestamp || "—";

    // Event type badge
    const tdType = document.createElement("td");
    tdType.appendChild(makeEventBadge(ev.event_type));

    // File path
    const tdPath = document.createElement("td");
    tdPath.style.fontSize = "0.82rem";
    const parts = (ev.filepath || "").replace(/\\/g, "/").split("/");
    const basename = parts[parts.length - 1] || ev.filepath;
    tdPath.title = ev.filepath;        // safe attribute
    tdPath.textContent = basename;     // safe

    // Old hash
    const tdOld = document.createElement("td");
    tdOld.className  = "hash-cell";
    tdOld.textContent = ev.old_hash ? ev.old_hash.substring(0, 12) + "…" : "—";

    // New hash
    const tdNew = document.createElement("td");
    tdNew.className  = "hash-cell";
    tdNew.textContent = ev.new_hash ? ev.new_hash.substring(0, 12) + "…" : "—";

    tr.appendChild(tdId);
    tr.appendChild(tdTs);
    tr.appendChild(tdType);
    tr.appendChild(tdPath);
    tr.appendChild(tdOld);
    tr.appendChild(tdNew);
    tbody.appendChild(tr);
  });
}


/* ============================================================
   8. Shared DOM utilities
   ============================================================ */

/** Set textContent of element by id */
function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

/** Shorten a long path for display */
function shortenPath(path, max = 55) {
  if (!path || path.length <= max) return path;
  return "…" + path.slice(-(max - 1));
}

/** Build a status badge element (safe DOM construction) */
function makeBadge(status) {
  const span = document.createElement("span");
  const map  = { OK: "badge-ok", MODIFIED: "badge-modified", DELETED: "badge-deleted" };
  span.className   = "fg-badge " + (map[status] || "badge-removed");
  span.textContent = status;   // safe
  return span;
}

/** Build an event-type badge element */
function makeEventBadge(type) {
  const span = document.createElement("span");
  const map  = {
    ADDED:       "badge-added",
    MODIFIED:    "badge-modified",
    DELETED:     "badge-deleted",
    RESTORED:    "badge-restored",
    REBASELINED: "badge-rebaselined",
    REMOVED:     "badge-removed",
  };
  span.className   = "fg-badge " + (map[type] || "badge-removed");
  span.textContent = type;     // safe
  return span;
}

/** Build a small action button */
function makeBtn(variant, icon, title, onClick, disabled = false) {
  const btn = document.createElement("button");
  btn.className = `fg-btn fg-btn-${variant}`;
  btn.title = title;
  btn.disabled = disabled;
  btn.innerHTML = `<i class="bi ${icon}"></i>`;
  btn.addEventListener("click", onClick);
  return btn;
}

/** Empty-state block */
function emptyState(icon, title, sub) {
  const wrap = document.createElement("div");
  wrap.className = "empty-state";

  const ic = document.createElement("div");
  ic.className = "empty-icon";
  ic.innerHTML = `<i class="bi ${icon}"></i>`;

  const t = document.createElement("div");
  t.className   = "empty-title";
  t.textContent = title;    // safe

  const s = document.createElement("div");
  s.className   = "empty-sub";
  s.textContent = sub;      // safe

  wrap.appendChild(ic);
  wrap.appendChild(t);
  wrap.appendChild(s);
  return wrap;
}

/** Single loading table row */
function loadingRow(colspan) {
  const tr = document.createElement("tr");
  tr.className = "loading-row";
  const td = document.createElement("td");
  td.colSpan = colspan;
  td.style.padding    = "40px";
  td.style.textAlign  = "center";
  td.style.color      = "var(--fg-text-muted)";
  td.textContent = "Loading…";
  tr.appendChild(td);
  return tr;
}

/** Single error table row */
function errorRow(colspan, message) {
  const tr = document.createElement("tr");
  const td = document.createElement("td");
  td.colSpan = colspan;
  td.style.padding   = "30px";
  td.style.textAlign = "center";
  td.style.color     = "var(--fg-modified)";
  td.textContent = message;   // safe
  tr.appendChild(td);
  return tr;
}

/** Inline feedback message (non-toast) */
function setFeedback(el, type, message) {
  if (!el) return;
  const colors = {
    success: "var(--fg-ok)",
    error:   "var(--fg-modified)",
    warning: "var(--fg-deleted)",
  };
  el.style.color = colors[type] || "var(--fg-text-secondary)";
  el.textContent = message;   // safe
}

/** escHtml — used only for HTML attribute values, not for text content */
function escHtml(str) {
  if (str == null) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
