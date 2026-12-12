/* ===================================================================
   MEDINEXA – script.js
   Smart Medicine Access & Pharmacy Management Platform (prototype)

   How this file is organised:
     1. Constants & small helpers
     2. Icons
     3. Demo data + LocalStorage (load / save / reset)
     4. Business logic (expiry status, reservations, inventory)
     5. Render functions (one per screen)
     6. Modals, toasts, forms
     7. Event handling, routing and start-up

   All data lives in ONE object called `state`, saved in LocalStorage.
   Every time data changes we call saveState() and then renderAll().
   =================================================================== */
"use strict";

/* ------------------------------------------------------------------
   1. CONSTANTS & HELPERS
   ------------------------------------------------------------------ */
const STORAGE_KEY = "medinexa_data_v1";
const LOW_STOCK_LIMIT = 10;     // quantity below this = low stock
const NEAR_EXPIRY_DAYS = 30;    // expiring within this many days = near expiry

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

/** Escape text before putting it inside HTML (prevents broken markup / XSS). */
function esc(value) {
  return String(value).replace(/[&<>"']/g, c => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

function pad(n) { return String(n).padStart(2, "0"); }

/** Date -> "YYYY-MM-DD" in local time. */
function toISODate(d) {
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

/** Returns the date that is `n` days from today as "YYYY-MM-DD". */
function addDays(n) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** How many days from today until the given "YYYY-MM-DD" date (negative = past). */
function daysUntil(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const target = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target - today) / 86400000);
}

function uid(prefix) {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function money(n) { return "₹" + Number(n).toFixed(2); }

function fmtDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function fmtDateTime(iso) {
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
  });
}

/** "5 min ago", "3 h ago", "2 d ago" */
function timeAgo(iso) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return mins + " min ago";
  if (mins < 1440) return Math.round(mins / 60) + " h ago";
  return Math.round(mins / 1440) + " d ago";
}

/** "20:45" -> "8:45 PM" */
function fmtTime12(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return ((h % 12) || 12) + ":" + pad(m) + " " + (h >= 12 ? "PM" : "AM");
}

/* ------------------------------------------------------------------
   2. ICONS (small inline SVG set, so no external files are needed)
   ------------------------------------------------------------------ */
const ICONS = {
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  clipboard: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  package: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
  inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  chart: '<line x1="12" y1="20" x2="12" y2="10"/><line x1="18" y1="20" x2="18" y2="4"/><line x1="6" y1="20" x2="6" y2="16"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
  menu: '<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  store: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
  pill: '<path d="M10.5 20.5l10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7z"/><line x1="8.5" y1="8.5" x2="15.5" y2="15.5"/>'
};

function svg(name, size = 18) {
  return '<svg class="icon" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    (ICONS[name] || "") + "</svg>";
}

/** Replace every <span data-icon="..."> in the page with its SVG. */
function hydrateIcons() {
  $$("[data-icon]").forEach(el => {
    if (!el.dataset.done) { el.innerHTML = svg(el.dataset.icon); el.dataset.done = "1"; }
  });
}

/* ------------------------------------------------------------------
   3. DEMO DATA + LOCALSTORAGE
   ------------------------------------------------------------------ */

/**
 * Builds a fresh set of DEMO data. Expiry dates are calculated from today,
 * so near-expiry / expired examples always work whenever you run the demo.
 */
function buildDemoData() {
  const minsAgo = m => new Date(Date.now() - m * 60000).toISOString();

  const pharmacies = [
    { id: "ph1", name: "HealthPlus Pharmacy", locality: "Benz Circle", owner: "R. Kumar" },
    { id: "ph2", name: "CityCare Medicals", locality: "Labbipet", owner: "S. Devi" },
    { id: "ph3", name: "LifeLine Chemists", locality: "Governorpet", owner: "A. Rao" },
    { id: "ph4", name: "WellCare Drugstore", locality: "Patamata", owner: "M. Khan" }
  ];

  // med(id, pharmacyId, name, batch, quantity, price, expiry in N days, updated N minutes ago)
  const med = (id, ph, name, batch, qty, price, expDays, updMin) => ({
    id, pharmacyId: ph, name, batch, qty, price, expiry: addDays(expDays), updatedAt: minsAgo(updMin)
  });

  const medicines = [
    // HealthPlus
    med("m1", "ph1", "Paracetamol 500mg", "PCM-2401", 120, 22, 400, 35),
    med("m2", "ph1", "Amoxicillin 500mg", "AMX-1187", 8, 95, 200, 90),      // low stock
    med("m3", "ph1", "Cetirizine 10mg", "CTZ-0932", 45, 30, 20, 150),       // near expiry
    med("m4", "ph1", "Metformin 500mg", "MET-7710", 60, 40, 300, 20),
    // CityCare
    med("m5", "ph2", "Paracetamol 500mg", "PCM-2388", 5, 24, 250, 12),      // low stock
    med("m6", "ph2", "Azithromycin 250mg", "AZI-4410", 30, 115, 180, 60),
    med("m7", "ph2", "Pantoprazole 40mg", "PAN-3321", 70, 68, 12, 240),     // near expiry
    med("m8", "ph2", "ORS Sachet", "ORS-0099", 200, 18, -5, 500),           // EXPIRED
    med("m9", "ph2", "Cetirizine 10mg", "CTZ-1120", 25, 28, 365, 45),
    // LifeLine
    med("m10", "ph3", "Paracetamol 500mg", "PCM-2290", 80, 21, 500, 10),
    med("m11", "ph3", "Metformin 500mg", "MET-7702", 14, 38, 150, 300),
    med("m12", "ph3", "Amoxicillin 500mg", "AMX-1203", 40, 92, 45, 75),
    med("m13", "ph3", "Pantoprazole 40mg", "PAN-3340", 0, 70, 220, 400),    // out of stock
    med("m14", "ph3", "Azithromycin 250mg", "AZI-4392", 9, 118, 25, 30),    // low + near expiry
    // WellCare
    med("m15", "ph4", "Cetirizine 10mg", "CTZ-1099", 33, 29, 280, 55),
    med("m16", "ph4", "ORS Sachet", "ORS-0120", 150, 20, 300, 80),
    med("m17", "ph4", "Paracetamol 500mg", "PCM-2415", 60, 23, 220, 15)
  ];

  // Build a reservation record from a medicine id
  const resv = (id, medId, qty, status, createdMin, updatedMin) => {
    const m = medicines.find(x => x.id === medId);
    const p = pharmacies.find(x => x.id === m.pharmacyId);
    return {
      id, medicineId: m.id, pharmacyId: p.id, medicineName: m.name, pharmacyName: p.name,
      qty, patientName: "Demo Patient", status,
      createdAt: minsAgo(createdMin), updatedAt: minsAgo(updatedMin)
    };
  };

  return {
    version: 1,
    meta: { pharmacyId: "ph1", patientName: "Demo Patient" },
    pharmacies,
    medicines,
    reservations: [
      resv("r1", "m10", 5, "Accepted", 1500, 1480),
      resv("r2", "m5", 1, "Pending", 40, 40),
      resv("r3", "m12", 1, "Rejected", 900, 880),
      resv("r4", "m2", 2, "Pending", 25, 25)
    ],
    schedules: [
      { id: "s1", medicine: "Cetirizine 10mg (sample entry)", prescribedTime: "21:00", reminderTime: "20:45", lastNotified: null }
    ]
  };
}

/** Loads saved data, or creates demo data the first time the app runs. */
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.medicines) && Array.isArray(parsed.reservations) &&
          Array.isArray(parsed.pharmacies) && Array.isArray(parsed.schedules)) {
        return parsed;
      }
    }
  } catch (err) { /* corrupted data -> fall through and rebuild */ }
  const fresh = buildDemoData();
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh)); } catch (err) { /* ignore */ }
  return fresh;
}

let state = loadState();

/** Saves the whole state to LocalStorage. Call after every change. */
function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    toast("Could not save data in this browser (storage may be disabled).", "error");
  }
}

/** Reset button: replace everything with fresh demo data. */
function resetDemoData() {
  askConfirm({
    title: "Reset demo data",
    text: "All your changes (medicines, reservations, schedules) will be lost and the original demo data restored.",
    confirmText: "Reset",
    onConfirm: () => {
      state = buildDemoData();
      saveState();
      renderAll();
      toast("Demo data has been reset.", "info");
    }
  });
}

/* ------------------------------------------------------------------
   4. BUSINESS LOGIC
   ------------------------------------------------------------------ */
const getPharmacy = id => state.pharmacies.find(p => p.id === id);
const getMedicine = id => state.medicines.find(m => m.id === id);
function currentPharmacy() {
  return getPharmacy(state.meta.pharmacyId) || state.pharmacies[0];
}

/**
 * Works out the alert status of one medicine.
 *  expired    -> expiry date is before today
 *  nearExpiry -> expires today or within the next 30 days
 *  low        -> quantity below 10 (this includes 0)
 */
function medStatus(m) {
  const days = daysUntil(m.expiry);
  return {
    days,
    expired: days < 0,
    nearExpiry: days >= 0 && days <= NEAR_EXPIRY_DAYS,
    low: m.qty < LOW_STOCK_LIMIT,
    out: m.qty === 0
  };
}

/**
 * Creates a Pending reservation. Returns an error message string, or null if OK.
 * Rules: medicine must exist, must not be expired, quantity must be a whole
 * number from 1 up to the stock currently available.
 */
function createReservation(medId, qtyRaw, patientName) {
  const m = getMedicine(medId);
  if (!m) return "This medicine is no longer listed.";
  const s = medStatus(m);
  if (s.expired) return "This medicine is expired and cannot be reserved.";
  const name = String(patientName || "").trim();
  if (!name) return "Please enter your name.";
  const qty = Number(qtyRaw);
  if (qtyRaw === "" || !Number.isInteger(qty) || qty < 1) return "Quantity must be a whole number of at least 1.";
  if (qty > m.qty) return "Only " + m.qty + " unit(s) available. Please reduce the quantity.";

  const ph = getPharmacy(m.pharmacyId);
  const now = new Date().toISOString();
  state.reservations.push({
    id: uid("r"), medicineId: m.id, pharmacyId: m.pharmacyId,
    medicineName: m.name, pharmacyName: ph ? ph.name : "Unknown",
    qty, patientName: name, status: "Pending", createdAt: now, updatedAt: now
  });
  state.meta.patientName = name;
  saveState();
  renderAll();
  return null;
}

/**
 * Pharmacy accepts or rejects a Pending reservation.
 * On ACCEPT we re-check stock (it may have changed since the request was made)
 * and then subtract the quantity from inventory.
 */
function respondReservation(id, decision) {
  const r = state.reservations.find(x => x.id === id);
  if (!r || r.status !== "Pending") return;

  if (decision === "Accepted") {
    const m = getMedicine(r.medicineId);
    if (!m) { toast("This medicine was removed from inventory. Please reject the request.", "error"); return; }
    if (medStatus(m).expired) { toast("Cannot accept: this medicine has expired.", "error"); return; }
    if (r.qty > m.qty) {
      toast("Cannot accept: requested " + r.qty + " but only " + m.qty + " in stock.", "error");
      return;
    }
    m.qty -= r.qty;                              // update stock
    m.updatedAt = new Date().toISOString();
  }

  r.status = decision;
  r.updatedAt = new Date().toISOString();
  saveState();
  renderAll();
  toast("Request " + decision.toLowerCase() + " for " + r.medicineName + ".", decision === "Accepted" ? "success" : "info");
}

/** Validates the add/edit medicine form. Returns {error} or {value}. */
function validateMedForm(fd) {
  const name = (fd.name || "").trim();
  const batch = (fd.batch || "").trim();
  const qty = Number(fd.qty);
  const price = Number(fd.price);
  if (!name) return { error: "Medicine name is required." };
  if (!batch) return { error: "Batch number is required." };
  if (fd.qty === "" || !Number.isInteger(qty) || qty < 0) return { error: "Stock quantity must be a whole number (0 or more)." };
  if (fd.price === "" || isNaN(price) || price < 0) return { error: "Price must be a number (0 or more)." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fd.expiry || "")) return { error: "Please choose an expiry date." };
  return { value: { name, batch, qty, price: Math.round(price * 100) / 100, expiry: fd.expiry } };
}

function addMedicine(fd) {
  const v = validateMedForm(fd);
  if (v.error) return v.error;
  state.medicines.push({
    id: uid("m"), pharmacyId: currentPharmacy().id, ...v.value, updatedAt: new Date().toISOString()
  });
  saveState(); renderAll();
  toast(v.value.name + " added to inventory.");
  return null;
}

function editMedicine(id, fd) {
  const m = getMedicine(id);
  if (!m) return "Medicine not found.";
  const v = validateMedForm(fd);
  if (v.error) return v.error;
  Object.assign(m, v.value, { updatedAt: new Date().toISOString() });
  saveState(); renderAll();
  toast(m.name + " updated.");
  return null;
}

/** Deleting a medicine auto-rejects any Pending requests for it. */
function deleteMedicine(id) {
  const m = getMedicine(id);
  if (!m) return;
  askConfirm({
    title: "Delete medicine",
    text: "Delete " + m.name + " (batch " + m.batch + ") from inventory? Any pending requests for it will be rejected.",
    confirmText: "Delete",
    onConfirm: () => {
      state.reservations.forEach(r => {
        if (r.medicineId === id && r.status === "Pending") {
          r.status = "Rejected"; r.updatedAt = new Date().toISOString();
        }
      });
      state.medicines = state.medicines.filter(x => x.id !== id);
      saveState(); renderAll();
      toast(m.name + " deleted.", "info");
    }
  });
}

/** Next time (Date) the given "HH:MM" will happen, today or tomorrow. */
function nextOccurrence(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
  return d;
}

function humanCountdown(date) {
  const mins = Math.max(0, Math.round((date.getTime() - Date.now()) / 60000));
  const h = Math.floor(mins / 60), m = mins % 60;
  return h > 0 ? "in " + h + "h " + m + "m" : "in " + m + " min";
}

/* ------------------------------------------------------------------
   5. RENDER FUNCTIONS
   ------------------------------------------------------------------ */
const badge = (text, cls) => '<span class="badge badge-' + cls + '">' + esc(text) + "</span>";
const emptyState = (title, text) => '<div class="empty"><strong>' + esc(title) + "</strong>" + esc(text) + "</div>";

function statusBadges(m) {
  const s = medStatus(m);
  const out = [];
  if (s.expired) out.push(badge("Expired", "expired"));
  else if (s.nearExpiry) out.push(badge(s.days === 0 ? "Expires today" : "Expires in " + s.days + " day" + (s.days === 1 ? "" : "s"), "near"));
  if (s.out) out.push(badge("Out of stock", "out"));
  else if (s.low) out.push(badge("Low stock", "low"));
  if (!out.length) out.push(badge("OK", "ok"));
  return '<div class="badges">' + out.join("") + "</div>";
}

/* ----- Patient: search results ----- */
function renderSearch() {
  const q = $("#search-input").value.trim().toLowerCase();
  const sort = $("#search-sort").value;

  let rows = state.medicines
    .filter(m => m.name.toLowerCase().includes(q))
    .map(m => ({ m, ph: getPharmacy(m.pharmacyId), s: medStatus(m) }));

  const expiredHidden = rows.filter(r => r.s.expired).length;
  rows = rows.filter(r => !r.s.expired && r.ph);   // expired medicines are never shown as available

  if (sort === "price") rows.sort((a, b) => a.m.price - b.m.price);
  else if (sort === "stock") rows.sort((a, b) => b.m.qty - a.m.qty);
  else rows.sort((a, b) => a.ph.name.localeCompare(b.ph.name));

  $("#search-note").textContent = q
    ? rows.length + " result(s) for \"" + $("#search-input").value.trim() + "\"" +
      (expiredHidden ? " · " + expiredHidden + " expired listing(s) hidden for safety" : "")
    : "Showing all available medicines from nearby pharmacies (Demo Data).";

  if (!rows.length) {
    $("#search-results").innerHTML = emptyState("No pharmacy has this medicine available", "Try a different name or part of the name.");
    return;
  }

  $("#search-results").innerHTML =
    '<div class="table-wrap"><table class="rtable"><thead><tr>' +
    "<th>Medicine</th><th>Pharmacy</th><th>Locality</th><th>Stock</th><th>Price</th><th>Last updated</th><th></th>" +
    "</tr></thead><tbody>" +
    rows.map(({ m, ph, s }) =>
      "<tr>" +
      '<td data-label="Medicine"><div class="cell-title">' + esc(m.name) + "</div></td>" +
      '<td data-label="Pharmacy">' + esc(ph.name) + "</td>" +
      '<td data-label="Locality">' + esc(ph.locality) + "</td>" +
      '<td data-label="Stock" class="num">' + m.qty + " " +
        (s.out ? badge("Out of stock", "out") : s.low ? badge("Low stock", "low") : "") + "</td>" +
      '<td data-label="Price" class="num">' + money(m.price) + "</td>" +
      '<td data-label="Last updated"><span title="' + esc(fmtDateTime(m.updatedAt)) + '">' + timeAgo(m.updatedAt) + "</span></td>" +
      '<td class="cell-actions"><button class="btn btn-primary btn-sm" data-action="reserve" data-id="' + m.id + '"' +
        (m.qty === 0 ? " disabled" : "") + ">" + (m.qty === 0 ? "Unavailable" : "Reserve") + "</button></td>" +
      "</tr>"
    ).join("") + "</tbody></table></div>";
}

/* ----- Patient: reservation history ----- */
function renderReservations() {
  const all = state.reservations.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const count = s => all.filter(r => r.status === s).length;

  $("#res-summary").innerHTML =
    '<div class="stat blue"><div class="stat-label">Total requests</div><div class="stat-value">' + all.length + "</div></div>" +
    '<div class="stat amber"><div class="stat-label">Pending</div><div class="stat-value">' + count("Pending") + "</div></div>" +
    '<div class="stat green"><div class="stat-label">Accepted</div><div class="stat-value">' + count("Accepted") + "</div></div>" +
    '<div class="stat red"><div class="stat-label">Rejected</div><div class="stat-value">' + count("Rejected") + "</div></div>";

  const filter = $("#res-filter").value;
  const rows = filter === "all" ? all : all.filter(r => r.status === filter);

  if (!rows.length) {
    $("#res-list").innerHTML = emptyState("No reservations to show", "Search for a medicine and press Reserve to create one.");
    return;
  }
  $("#res-list").innerHTML =
    '<div class="table-wrap"><table class="rtable"><thead><tr>' +
    "<th>Medicine</th><th>Pharmacy</th><th>Qty</th><th>Requested</th><th>Status</th><th>Last update</th>" +
    "</tr></thead><tbody>" +
    rows.map(r =>
      "<tr>" +
      '<td data-label="Medicine"><div class="cell-title">' + esc(r.medicineName) + '</div><div class="cell-sub">for ' + esc(r.patientName) + "</div></td>" +
      '<td data-label="Pharmacy">' + esc(r.pharmacyName) + "</td>" +
      '<td data-label="Qty" class="num">' + r.qty + "</td>" +
      '<td data-label="Requested">' + esc(fmtDateTime(r.createdAt)) + "</td>" +
      '<td data-label="Status">' + badge(r.status, r.status.toLowerCase()) + "</td>" +
      '<td data-label="Last update">' + timeAgo(r.updatedAt) + "</td>" +
      "</tr>"
    ).join("") + "</tbody></table></div>";
}

/* ----- Patient: medication schedule ----- */
function renderSchedule() {
  // Upcoming reminders, soonest first
  const upcoming = state.schedules
    .map(s => ({ s, when: nextOccurrence(s.reminderTime) }))
    .sort((a, b) => a.when - b.when);

  $("#upcoming-list").innerHTML = upcoming.length
    ? upcoming.map(({ s, when }) => {
        const isToday = toISODate(when) === toISODate(new Date());
        return '<div class="reminder"><span class="ico">' + svg("bell", 22) + "</span>" +
          '<div><div class="cell-title">' + esc(s.medicine) + "</div>" +
          '<div class="cell-sub">Prescribed time: ' + fmtTime12(s.prescribedTime) + "</div></div>" +
          '<div class="when">' + fmtTime12(s.reminderTime) + '<div class="cell-sub">' +
          (isToday ? "Today" : "Tomorrow") + " · " + humanCountdown(when) + "</div></div></div>";
      }).join("")
    : emptyState("No upcoming reminders", "Add a medication schedule to see reminders here.");

  $("#schedule-list").innerHTML = state.schedules.length
    ? '<div class="table-wrap"><table class="rtable"><thead><tr><th>Medicine</th><th>Prescribed time</th><th>Reminder time</th><th></th></tr></thead><tbody>' +
      state.schedules.map(s =>
        "<tr>" +
        '<td data-label="Medicine"><div class="cell-title">' + esc(s.medicine) + "</div></td>" +
        '<td data-label="Prescribed">' + fmtTime12(s.prescribedTime) + "</td>" +
        '<td data-label="Reminder">' + fmtTime12(s.reminderTime) + "</td>" +
        '<td class="cell-actions"><button class="btn btn-ghost btn-sm" data-action="delete-schedule" data-id="' + s.id + '">' +
          svg("trash", 15) + "Remove</button></td></tr>"
      ).join("") + "</tbody></table></div>"
    : emptyState("No schedules yet", "Use the form above to add one.");
}

/* ----- Pharmacy: inventory ----- */
function renderInventory() {
  const ph = currentPharmacy();
  $("#inv-heading").textContent = ph.name + " · " + ph.locality + " (Demo Data)";

  const all = state.medicines.filter(m => m.pharmacyId === ph.id);
  const stats = all.map(m => medStatus(m));
  const lowCount = stats.filter(s => s.low && !s.expired).length;
  const nearCount = stats.filter(s => s.nearExpiry).length;
  const expiredCount = stats.filter(s => s.expired).length;

  $("#inv-summary").innerHTML =
    '<div class="stat blue"><div class="stat-label">Medicines listed</div><div class="stat-value">' + all.length + "</div></div>" +
    '<div class="stat amber"><div class="stat-label">Low stock (&lt; ' + LOW_STOCK_LIMIT + ')</div><div class="stat-value">' + lowCount + "</div></div>" +
    '<div class="stat amber"><div class="stat-label">Expiring in ' + NEAR_EXPIRY_DAYS + ' days</div><div class="stat-value">' + nearCount + "</div></div>" +
    '<div class="stat red"><div class="stat-label">Expired</div><div class="stat-value">' + expiredCount + "</div></div>";

  // Alert banners
  let alerts = "";
  const lowItems = all.filter(m => medStatus(m).low && !medStatus(m).expired);
  const nearItems = all.filter(m => medStatus(m).nearExpiry);
  const expItems = all.filter(m => medStatus(m).expired);
  if (expItems.length) {
    alerts += '<div class="notice notice-danger"><span>' + svg("alert") + "</span><div><strong>Expired – remove from sale:</strong><ul>" +
      expItems.map(m => "<li>" + esc(m.name) + " (batch " + esc(m.batch) + ", expired " + fmtDate(m.expiry) + ")</li>").join("") + "</ul></div></div>";
  }
  if (nearItems.length) {
    alerts += '<div class="notice notice-warn"><span>' + svg("alert") + "</span><div><strong>Expiring within " + NEAR_EXPIRY_DAYS + " days:</strong><ul>" +
      nearItems.map(m => "<li>" + esc(m.name) + " (batch " + esc(m.batch) + ") – " + medStatus(m).days + " day(s) left, " + m.qty + " units</li>").join("") + "</ul></div></div>";
  }
  if (lowItems.length) {
    alerts += '<div class="notice notice-warn"><span>' + svg("alert") + "</span><div><strong>Low stock:</strong><ul>" +
      lowItems.map(m => "<li>" + esc(m.name) + " – only " + m.qty + " unit(s) left</li>").join("") + "</ul></div></div>";
  }
  $("#inv-alerts").innerHTML = alerts;

  // Table (with optional text filter)
  const q = $("#inv-filter").value.trim().toLowerCase();
  const rows = all.filter(m => m.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));

  if (!rows.length) {
    $("#inv-table").innerHTML = emptyState("No medicines found", all.length ? "Try a different filter." : "Press “Add Medicine” to create your first item.");
    return;
  }
  $("#inv-table").innerHTML =
    '<div class="table-wrap"><table class="rtable"><thead><tr>' +
    "<th>Medicine</th><th>Batch</th><th>Stock</th><th>Price</th><th>Expiry</th><th>Status</th><th>Updated</th><th></th>" +
    "</tr></thead><tbody>" +
    rows.map(m => {
      const s = medStatus(m);
      const cls = s.expired ? "row-expired" : s.nearExpiry ? "row-near" : s.low ? "row-low" : "";
      return '<tr class="' + cls + '">' +
        '<td data-label="Medicine"><div class="cell-title">' + esc(m.name) + "</div></td>" +
        '<td data-label="Batch">' + esc(m.batch) + "</td>" +
        '<td data-label="Stock" class="num">' + m.qty + "</td>" +
        '<td data-label="Price" class="num">' + money(m.price) + "</td>" +
        '<td data-label="Expiry">' + fmtDate(m.expiry) + "</td>" +
        '<td data-label="Status">' + statusBadges(m) + "</td>" +
        '<td data-label="Updated">' + timeAgo(m.updatedAt) + "</td>" +
        '<td class="cell-actions"><div class="actions">' +
          '<button class="btn btn-ghost btn-sm" data-action="edit-med" data-id="' + m.id + '">' + svg("edit", 15) + "Edit</button>" +
          '<button class="btn btn-ghost btn-sm" data-action="delete-med" data-id="' + m.id + '" aria-label="Delete">' + svg("trash", 15) + "</button>" +
        "</div></td></tr>";
    }).join("") + "</tbody></table></div>";
}

/* ----- Pharmacy: incoming requests ----- */
function renderRequests() {
  const ph = currentPharmacy();
  $("#req-heading").textContent = ph.name + " · " + ph.locality + " (Demo Data)";

  const rows = state.reservations
    .filter(r => r.pharmacyId === ph.id)
    .sort((a, b) => {
      if ((a.status === "Pending") !== (b.status === "Pending")) return a.status === "Pending" ? -1 : 1;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
  const count = s => rows.filter(r => r.status === s).length;

  $("#req-summary").innerHTML =
    '<div class="stat amber"><div class="stat-label">Pending</div><div class="stat-value">' + count("Pending") + "</div></div>" +
    '<div class="stat green"><div class="stat-label">Accepted</div><div class="stat-value">' + count("Accepted") + "</div></div>" +
    '<div class="stat red"><div class="stat-label">Rejected</div><div class="stat-value">' + count("Rejected") + "</div></div>";

  if (!rows.length) {
    $("#req-table").innerHTML = emptyState("No requests yet", "Requests from patients will appear here.");
    return;
  }
  $("#req-table").innerHTML =
    '<div class="table-wrap"><table class="rtable"><thead><tr>' +
    "<th>Patient</th><th>Medicine</th><th>Qty</th><th>Stock now</th><th>Requested</th><th>Status</th><th></th>" +
    "</tr></thead><tbody>" +
    rows.map(r => {
      const m = getMedicine(r.medicineId);
      const pending = r.status === "Pending";
      const stockCell = m
        ? m.qty + (pending && r.qty > m.qty ? " " + badge("Not enough", "out") : "")
        : badge("Removed", "out");
      return "<tr>" +
        '<td data-label="Patient">' + esc(r.patientName) + "</td>" +
        '<td data-label="Medicine"><div class="cell-title">' + esc(r.medicineName) + "</div></td>" +
        '<td data-label="Qty" class="num">' + r.qty + "</td>" +
        '<td data-label="Stock now" class="num">' + stockCell + "</td>" +
        '<td data-label="Requested">' + esc(fmtDateTime(r.createdAt)) + "</td>" +
        '<td data-label="Status">' + badge(r.status, r.status.toLowerCase()) + "</td>" +
        '<td class="cell-actions">' + (pending
          ? '<div class="actions"><button class="btn btn-success btn-sm" data-action="accept" data-id="' + r.id + '">' + svg("check", 15) + "Accept</button>" +
            '<button class="btn btn-danger btn-sm" data-action="reject" data-id="' + r.id + '">' + svg("x", 15) + "Reject</button></div>"
          : "") + "</td></tr>";
    }).join("") + "</tbody></table></div>";

  // Sidebar badge with pending count
  updateSidebarBadge();
}

function updateSidebarBadge() {
  const ph = currentPharmacy();
  const n = state.reservations.filter(r => r.pharmacyId === ph.id && r.status === "Pending").length;
  const el = $("#badge-req");
  el.textContent = n;
  el.hidden = n === 0;
}

/* ----- Admin dashboard ----- */
function barChart(items) {
  const max = Math.max(1, ...items.map(i => i.value));
  return '<div class="bars">' + items.map(i =>
    '<div class="bar-row"><div class="bar-label" title="' + esc(i.label) + '">' + esc(i.label) + "</div>" +
    '<div class="bar-track"><div class="bar-fill ' + (i.cls || "") + '" style="width:' + (i.value / max * 100) + '%"></div></div>' +
    '<div class="bar-value">' + i.value + "</div></div>"
  ).join("") + "</div>";
}

function renderAdmin() {
  const meds = state.medicines;
  const res = state.reservations;
  const lowAll = meds.filter(m => medStatus(m).low && !medStatus(m).expired);
  const nearAll = meds.filter(m => medStatus(m).nearExpiry);
  const expiredAll = meds.filter(m => medStatus(m).expired);
  const pendingCount = res.filter(r => r.status === "Pending").length;

  $("#admin-cards").innerHTML =
    '<div class="stat"><div class="stat-label">Registered pharmacies (demo)</div><div class="stat-value">' + state.pharmacies.length + "</div></div>" +
    '<div class="stat blue"><div class="stat-label">Medicines listed</div><div class="stat-value">' + meds.length + "</div></div>" +
    '<div class="stat blue"><div class="stat-label">Total reservations</div><div class="stat-value">' + res.length + "</div></div>" +
    '<div class="stat amber"><div class="stat-label">Pending reservations</div><div class="stat-value">' + pendingCount + "</div></div>" +
    '<div class="stat amber"><div class="stat-label">Low-stock alerts</div><div class="stat-value">' + lowAll.length + "</div></div>" +
    '<div class="stat amber"><div class="stat-label">Near-expiry alerts</div><div class="stat-value">' + nearAll.length + "</div></div>" +
    '<div class="stat red"><div class="stat-label">Expired items</div><div class="stat-value">' + expiredAll.length + "</div></div>";

  // Analytics: reservations by status, reservations per pharmacy, stock per pharmacy, top requested medicines
  const byStatus = ["Pending", "Accepted", "Rejected"].map(s => ({
    label: s, value: res.filter(r => r.status === s).length,
    cls: s === "Pending" ? "amber" : s === "Accepted" ? "green" : "red"
  }));
  const perPharmacy = state.pharmacies.map(p => ({ label: p.name, value: res.filter(r => r.pharmacyId === p.id).length }));
  const stockPerPharmacy = state.pharmacies.map(p => ({
    label: p.name,
    value: meds.filter(m => m.pharmacyId === p.id && !medStatus(m).expired).reduce((sum, m) => sum + m.qty, 0)
  }));
  const counts = {};
  res.forEach(r => { counts[r.medicineName] = (counts[r.medicineName] || 0) + 1; });
  const topMeds = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([label, value]) => ({ label, value }));

  $("#admin-charts").innerHTML =
    '<div class="card"><div class="card-head"><h2>Reservations by status</h2></div>' + barChart(byStatus) + "</div>" +
    '<div class="card"><div class="card-head"><h2>Reservations per pharmacy</h2></div>' + barChart(perPharmacy) + "</div>" +
    '<div class="card"><div class="card-head"><h2>Sellable stock units per pharmacy</h2></div>' + barChart(stockPerPharmacy) + "</div>" +
    '<div class="card"><div class="card-head"><h2>Most requested medicines</h2></div>' +
      (topMeds.length ? barChart(topMeds) : emptyState("No data", "No reservations yet.")) + "</div>";

  const phName = id => { const p = getPharmacy(id); return p ? p.name : "Unknown"; };
  const alertTable = (items, extra) => items.length
    ? '<div class="table-wrap"><table><thead><tr><th>Medicine</th><th>Pharmacy</th><th>' + extra.head + "</th></tr></thead><tbody>" +
      items.map(m => "<tr><td>" + esc(m.name) + "</td><td>" + esc(phName(m.pharmacyId)) + "</td><td>" + extra.cell(m) + "</td></tr>").join("") +
      "</tbody></table></div>"
    : emptyState("All clear", "No alerts right now.");

  $("#admin-alerts").innerHTML =
    '<div class="card"><div class="card-head"><h2>Low-stock alerts</h2></div>' +
      alertTable(lowAll, { head: "Units left", cell: m => m.qty }) + "</div>" +
    '<div class="card"><div class="card-head"><h2>Near-expiry &amp; expired</h2></div>' +
      alertTable(nearAll.concat(expiredAll), {
        head: "Expiry",
        cell: m => fmtDate(m.expiry) + " " + (medStatus(m).expired ? badge("Expired", "expired") : badge(medStatus(m).days + " day(s)", "near"))
      }) + "</div>";

  $("#admin-pharmacies").innerHTML =
    '<div class="table-wrap"><table class="rtable"><thead><tr><th>Pharmacy</th><th>Locality</th><th>Owner</th><th>Medicines</th><th>Pending requests</th><th>Low stock</th><th>Near expiry</th></tr></thead><tbody>' +
    state.pharmacies.map(p => {
      const pm = meds.filter(m => m.pharmacyId === p.id);
      return "<tr>" +
        '<td data-label="Pharmacy"><div class="cell-title">' + esc(p.name) + "</div></td>" +
        '<td data-label="Locality">' + esc(p.locality) + "</td>" +
        '<td data-label="Owner">' + esc(p.owner) + "</td>" +
        '<td data-label="Medicines" class="num">' + pm.length + "</td>" +
        '<td data-label="Pending" class="num">' + res.filter(r => r.pharmacyId === p.id && r.status === "Pending").length + "</td>" +
        '<td data-label="Low stock" class="num">' + pm.filter(m => medStatus(m).low && !medStatus(m).expired).length + "</td>" +
        '<td data-label="Near expiry" class="num">' + pm.filter(m => medStatus(m).nearExpiry).length + "</td></tr>";
    }).join("") + "</tbody></table></div>";
}

/* ----- Home / landing page (live numbers from the demo data) ----- */
function renderHome() {
  // Paracetamol availability preview, cheapest first, never showing expired stock
  const rows = state.medicines
    .filter(m => m.name.toLowerCase().startsWith("paracetamol") && !medStatus(m).expired && getPharmacy(m.pharmacyId))
    .sort((a, b) => a.price - b.price)
    .slice(0, 4);

  $("#home-preview").innerHTML = rows.length
    ? rows.map(m => {
        const ph = getPharmacy(m.pharmacyId);
        return '<div class="preview-row"><div><div class="cell-title">' + esc(ph.name) + "</div>" +
          '<div class="cell-sub">' + esc(ph.locality) + " · " + m.qty + " in stock · " + money(m.price) + "</div></div>" +
          '<button class="btn btn-primary btn-sm" data-action="reserve" data-id="' + m.id + '"' + (m.qty === 0 ? " disabled" : "") + ">" +
          (m.qty === 0 ? "Out of stock" : "Reserve") + "</button></div>";
      }).join("")
    : emptyState("No pharmacy lists Paracetamol right now", "Add it from the pharmacy dashboard, or reset the demo data.");

  const alertCount = state.medicines.filter(m => { const s = medStatus(m); return s.low || s.nearExpiry || s.expired; }).length;
  $("#home-stats").innerHTML =
    '<div class="stat"><div class="stat-label">Pharmacies (demo)</div><div class="stat-value">' + state.pharmacies.length + "</div></div>" +
    '<div class="stat blue"><div class="stat-label">Medicines listed</div><div class="stat-value">' + state.medicines.length + "</div></div>" +
    '<div class="stat amber"><div class="stat-label">Pending requests</div><div class="stat-value">' + state.reservations.filter(r => r.status === "Pending").length + "</div></div>" +
    '<div class="stat red"><div class="stat-label">Stock &amp; expiry alerts</div><div class="stat-value">' + alertCount + "</div></div>";
}

/** Fill the pharmacy account drop-down in the top bar. */
function renderPharmacySelect() {
  const sel = $("#pharmacy-select");
  sel.innerHTML = state.pharmacies.map(p =>
    '<option value="' + p.id + '"' + (p.id === currentPharmacy().id ? " selected" : "") + ">" +
    esc(p.name) + " – " + esc(p.locality) + "</option>"
  ).join("");
}

/** Re-draws every screen. Cheap, so we simply call it after any change. */
function renderAll() {
  renderHome();
  renderPharmacySelect();
  renderSearch();
  renderReservations();
  renderSchedule();
  renderInventory();
  renderRequests();
  renderAdmin();
  updateSidebarBadge();
}

/* ------------------------------------------------------------------
   6. MODALS & TOASTS
   ------------------------------------------------------------------ */
function toast(message, type = "success", ms = 3500) {
  const box = document.createElement("div");
  box.className = "toast " + (type === "success" ? "" : type);
  box.textContent = message;
  $("#toast-root").appendChild(box);
  setTimeout(() => box.remove(), ms);
}

/**
 * Opens a modal with a form. `onSubmit(formDataObject)` must return an error
 * string (modal stays open and shows it) or null (modal closes).
 */
function openModal({ title, body, submitText = "Save", onSubmit }) {
  const root = $("#modal-root");
  root.innerHTML =
    '<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
    '<div class="modal-head"><h3>' + esc(title) + '</h3><button type="button" class="icon-btn" data-close="1" aria-label="Close">' + svg("x") + "</button></div>" +
    '<form id="modal-form" novalidate><div class="modal-body">' + body + "</div>" +
    '<div class="form-error" id="modal-error" hidden></div>' +
    '<div class="modal-foot"><button type="button" class="btn btn-ghost" data-close="1">Cancel</button>' +
    '<button type="submit" class="btn btn-primary">' + esc(submitText) + "</button></div></form></div></div>";

  const form = $("#modal-form");
  form.addEventListener("submit", ev => {
    ev.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    const err = onSubmit(data);
    if (err) {
      const box = $("#modal-error");
      box.textContent = err;
      box.hidden = false;
    } else {
      closeModal();
    }
  });
  const first = form.querySelector("input, select") || form.querySelector("button[type=submit]");
  if (first) first.focus();
}

function closeModal() { $("#modal-root").innerHTML = ""; }

/**
 * In-page confirmation dialog. (Browser confirm() popups are blocked inside
 * hosted pages, and a styled dialog looks better anyway.)
 */
function askConfirm({ title, text, confirmText = "Confirm", onConfirm }) {
  openModal({
    title,
    body: '<p class="confirm-text">' + esc(text) + "</p>",
    submitText: confirmText,
    onSubmit: () => { onConfirm(); return null; }
  });
}

function medFormHTML(m = {}) {
  const v = key => (m[key] === undefined ? "" : esc(m[key]));
  return '<label>Medicine name<input name="name" type="text" maxlength="60" value="' + v("name") + '" placeholder="e.g. Paracetamol 500mg"></label>' +
    '<div class="form-row">' +
    '<label>Batch number<input name="batch" type="text" maxlength="30" value="' + v("batch") + '" placeholder="e.g. PCM-2401"></label>' +
    '<label>Expiry date<input name="expiry" type="date" value="' + v("expiry") + '"></label></div>' +
    '<div class="form-row">' +
    '<label>Stock quantity<input name="qty" type="number" min="0" step="1" value="' + v("qty") + '"></label>' +
    '<label>Price (₹)<input name="price" type="number" min="0" step="0.01" value="' + v("price") + '"></label></div>';
}

function openReserveModal(medId) {
  const m = getMedicine(medId);
  if (!m) return;
  const ph = getPharmacy(m.pharmacyId);
  openModal({
    title: "Request reservation",
    submitText: "Send request",
    body:
      '<div class="modal-info"><strong>' + esc(m.name) + "</strong><br>" + esc(ph.name) + " · " + esc(ph.locality) +
      "<br>" + money(m.price) + " per unit · " + m.qty + " in stock</div>" +
      '<label>Your name<input name="patient" type="text" maxlength="40" value="' + esc(state.meta.patientName || "") + '"></label>' +
      '<label>Quantity needed<input name="qty" type="number" min="1" max="' + m.qty + '" step="1" value="1"></label>' +
      '<p class="hint">This is a request only. The pharmacy must accept it. Follow your doctor\'s prescription for how much you need.</p>',
    onSubmit: fd => {
      const err = createReservation(medId, fd.qty, fd.patient);
      if (!err) toast("Reservation request sent to " + ph.name + ". Status: Pending.");
      return err;
    }
  });
}

/* ------------------------------------------------------------------
   7. EVENTS, ROUTING & START-UP
   ------------------------------------------------------------------ */
const VIEWS = {
  "home": "MEDINEXA",
  "p-search": "Find Medicine",
  "p-res": "My Reservations",
  "p-sched": "Medication Reminders",
  "ph-inv": "Pharmacy Inventory",
  "ph-req": "Reservation Requests",
  "ad-dash": "Admin Overview"
};

/** Shows the screen named in the URL hash (e.g. #ph-inv). */
function route() {
  let id = location.hash.replace("#", "");
  if (!VIEWS[id]) id = "home";

  $$(".view").forEach(v => { v.hidden = v.id !== "view-" + id; });
  $$(".nav-link").forEach(a => a.classList.toggle("active", a.dataset.view === id));
  $("#page-title").textContent = VIEWS[id];
  $("#pharmacy-switch").hidden = !id.startsWith("ph-");
  closeSidebar();
  renderAll();
  if (window.scrollTo) { try { window.scrollTo(0, 0); } catch (e) { /* ignore */ } }
}

function openSidebar() { $("#sidebar").classList.add("open"); $("#sidebar-overlay").classList.add("show"); }
function closeSidebar() { $("#sidebar").classList.remove("open"); $("#sidebar-overlay").classList.remove("show"); }

/** One click listener handles every button that has a data-action attribute. */
document.addEventListener("click", e => {
  // Close modal (backdrop click or Cancel / X button)
  if (e.target.classList && e.target.classList.contains("modal-backdrop")) { closeModal(); return; }
  if (e.target.closest("[data-close]")) { closeModal(); return; }

  if (e.target.closest("#menu-btn")) { openSidebar(); return; }
  if (e.target.id === "sidebar-overlay") { closeSidebar(); return; }

  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const id = btn.dataset.id;

  switch (btn.dataset.action) {
    case "reserve": openReserveModal(id); break;
    case "accept": respondReservation(id, "Accepted"); break;
    case "reject": respondReservation(id, "Rejected"); break;
    case "add-med":
      openModal({ title: "Add new medicine", body: medFormHTML(), submitText: "Add medicine", onSubmit: fd => addMedicine(fd) });
      break;
    case "edit-med": {
      const m = getMedicine(id);
      if (m) openModal({ title: "Edit medicine", body: medFormHTML(m), submitText: "Save changes", onSubmit: fd => editMedicine(id, fd) });
      break;
    }
    case "delete-med": deleteMedicine(id); break;
    case "delete-schedule":
      state.schedules = state.schedules.filter(s => s.id !== id);
      saveState(); renderAll(); toast("Schedule removed.", "info");
      break;
    case "reset-demo": resetDemoData(); break;
  }
});

document.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });

// Live search / filter inputs
$("#search-input").addEventListener("input", renderSearch);
$("#search-sort").addEventListener("change", renderSearch);
$("#res-filter").addEventListener("change", renderReservations);
$("#inv-filter").addEventListener("input", renderInventory);

// Pharmacy account switcher (demo: lets one browser act as any pharmacy)
$("#pharmacy-select").addEventListener("change", e => {
  state.meta.pharmacyId = e.target.value;
  saveState();
  renderAll();
});

// Medication schedule form
$("#schedule-form").addEventListener("submit", e => {
  e.preventDefault();
  const form = e.target;
  const medicine = form.elements.medicine.value.trim();
  const prescribed = form.elements.prescribed.value;
  const reminder = form.elements.reminder.value;
  const errBox = $("#schedule-error");

  let error = "";
  if (!medicine) error = "Please enter the medicine name from your prescription.";
  else if (!prescribed) error = "Please choose the prescribed time.";
  else if (!reminder) error = "Please choose a reminder time.";

  if (error) { errBox.textContent = error; errBox.hidden = false; return; }
  errBox.hidden = true;

  state.schedules.push({ id: uid("s"), medicine, prescribedTime: prescribed, reminderTime: reminder, lastNotified: null });
  saveState();
  form.reset();
  renderAll();
  toast("Medication schedule added.");
});

/**
 * Reminder check. Runs every 15 seconds. When the clock matches a reminder
 * time, an on-screen notification is shown (once per day per schedule).
 * Note: this only works while the page is open in the browser.
 */
function checkReminders() {
  const now = new Date();
  const hhmm = pad(now.getHours()) + ":" + pad(now.getMinutes());
  const today = toISODate(now);
  let changed = false;
  state.schedules.forEach(s => {
    if (s.reminderTime === hhmm && s.lastNotified !== today) {
      s.lastNotified = today;
      changed = true;
      toast("Reminder: " + s.medicine + " is due at " + fmtTime12(s.prescribedTime) + ". Follow your doctor's instructions.", "info", 9000);
    }
  });
  if (changed) saveState();
  if (!$("#view-p-sched").hidden) renderSchedule();   // keep the countdown fresh
}

window.addEventListener("hashchange", route);

// ----- Start-up -----
hydrateIcons();
route();
checkReminders();
setInterval(checkReminders, 15000);
