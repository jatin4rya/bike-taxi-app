/**
 * Bike Taxi Earnings Calculator – India
 * Full app logic: calculations, local storage, charts, CSV/JSON export
 */

'use strict';

// ═══════════════════════════════════════════
//  CONSTANTS & DEFAULT PRESETS
// ═══════════════════════════════════════════
const STORAGE_KEY = 'biketaxi_records';
const SETTINGS_KEY = 'biketaxi_settings';

const PLATFORM_PRESETS = {
  rapido:  { commission: 20, label: 'Rapido' },
  uber:    { commission: 25, label: 'Uber Moto' },
  indrive: { commission: 10, label: 'InDrive' },
  custom:  { commission: 0,  label: 'Custom' },
};

const DEFAULT_SETTINGS = {
  theme: 'auto',         // 'auto' | 'light' | 'dark'
  autoSave: false,
  defaultPlatform: '',
  presets: {
    rapido: 20,
    uber: 25,
    indrive: 10,
  },
};

// ═══════════════════════════════════════════
//  STATE
// ═══════════════════════════════════════════
let settings = { ...DEFAULT_SETTINGS };
let lastCalcResult = null;
let historyChart = null;
let currentPeriod = 'week';

// ═══════════════════════════════════════════
//  UTILITIES
// ═══════════════════════════════════════════
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function inr(n) {
  if (isNaN(n)) return '₹0';
  return '₹' + Math.round(n).toLocaleString('en-IN');
}

function inrDec(n, dec = 1) {
  if (isNaN(n)) return '₹0';
  return '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

function num(id) {
  const v = parseFloat($(id)?.value);
  return isNaN(v) ? 0 : v;
}

function showToast(msg, duration = 2500) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), duration);
}

function todayISO() {
  return new Date().toISOString().split('T')[0];
}

function formatDate(iso) {
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

function clamp(val, min, max) {
  return Math.min(Math.max(val, min), max);
}

// ═══════════════════════════════════════════
//  LOCAL STORAGE – RECORDS
// ═══════════════════════════════════════════
function loadRecords() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  } catch { return []; }
}

function saveRecords(records) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
}

function addRecord(record) {
  const records = loadRecords();
  // Replace if same date already exists
  const idx = records.findIndex(r => r.date === record.date);
  if (idx >= 0) {
    records[idx] = record;
    showToast("✅ Today's record updated");
  } else {
    records.push(record);
    showToast('✅ Record saved!');
  }
  records.sort((a, b) => b.date.localeCompare(a.date)); // newest first
  saveRecords(records);
  updateStorageInfo();
}

function deleteRecord(date) {
  const records = loadRecords().filter(r => r.date !== date);
  saveRecords(records);
  renderHistory();
  showToast('🗑️ Record deleted');
}

// ═══════════════════════════════════════════
//  LOCAL STORAGE – SETTINGS
// ═══════════════════════════════════════════
function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (s) {
      settings = { ...DEFAULT_SETTINGS, ...s };
      settings.presets = { ...DEFAULT_SETTINGS.presets, ...(s.presets || {}) };
    }
  } catch { /* use defaults */ }
}

function saveSettingsData() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

// ═══════════════════════════════════════════
//  THEME
// ═══════════════════════════════════════════
function applyTheme(theme) {
  if (theme === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
  } else if (theme === 'light') {
    document.documentElement.setAttribute('data-theme', 'light');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
  const isDark = theme === 'dark' || (theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const toggle = $('#darkModeToggle');
  if (toggle) {
    toggle.classList.toggle('on', isDark);
    toggle.setAttribute('aria-checked', isDark ? 'true' : 'false');
  }
  $('#themeToggleBtn').textContent = isDark ? '☀️' : '🌙';
}

// ═══════════════════════════════════════════
//  CALCULATION ENGINE
// ═══════════════════════════════════════════
function calculate() {
  // Read inputs
  const totalEarnings  = num('#totalEarnings');
  const commissionPct  = num('#commissionPct');
  const totalRides     = num('#totalRides');
  const hoursWorked    = num('#hoursWorked') || 8;
  const distanceKm     = num('#distanceKm');
  const mileage        = num('#mileage') || 45;
  const fuelPrice      = num('#fuelPrice') || 103;
  const maintenance    = num('#maintenance');
  const mobileData     = num('#mobileData');
  const otherExpenses  = num('#otherExpenses');

  // Validate mandatory fields
  if (totalEarnings === 0 && totalRides === 0) {
    showToast('⚠️ Enter at least earnings or ride count');
    return null;
  }

  // Core calculations
  const grossEarnings      = totalEarnings;
  const commissionAmount   = (grossEarnings * commissionPct) / 100;
  const netAfterCommission = grossEarnings - commissionAmount;
  const fuelConsumed       = mileage > 0 ? distanceKm / mileage : 0;
  const fuelCost           = fuelConsumed * fuelPrice;
  const totalExpenses      = maintenance + mobileData + otherExpenses;
  const finalProfit        = netAfterCommission - fuelCost - totalExpenses;

  // Per-unit metrics
  const earningsPerRide  = totalRides > 0 ? netAfterCommission / totalRides : 0;
  const earningsPerKm    = distanceKm > 0 ? netAfterCommission / distanceKm : 0;
  const earningsPerHour  = hoursWorked > 0 ? finalProfit / hoursWorked : 0;

  // Break-even: rides needed just to cover fixed costs
  const costPerRide = totalRides > 0 ? (fuelCost + totalExpenses) / totalRides : 0;
  const revenuePerRide = totalRides > 0 ? netAfterCommission / totalRides : 0;
  const breakevenRides = revenuePerRide > 0 ? Math.ceil((fuelCost + totalExpenses) / revenuePerRide) : 0;

  return {
    date: todayISO(),
    platform: getActivePlatform(),
    // Inputs snapshot
    totalEarnings, commissionPct, totalRides, hoursWorked,
    distanceKm, mileage, fuelPrice,
    maintenance, mobileData, otherExpenses,
    // Computed
    grossEarnings, commissionAmount, netAfterCommission,
    fuelConsumed, fuelCost, totalExpenses, finalProfit,
    earningsPerRide, earningsPerKm, earningsPerHour,
    breakevenRides,
  };
}

function getActivePlatform() {
  const chip = $$('.preset-chip').find(c => c.classList.contains('active'));
  return chip ? chip.dataset.preset : 'custom';
}

// ═══════════════════════════════════════════
//  RENDER RESULTS
// ═══════════════════════════════════════════
function renderResults(r) {
  const isProfit = r.finalProfit >= 0;

  // Summary cards
  $('#res-gross').textContent       = inr(r.grossEarnings);
  $('#res-profit').textContent      = inr(r.finalProfit);
  $('#res-commission').textContent  = inr(r.commissionAmount);
  $('#res-commission-pct').textContent = `${r.commissionPct.toFixed(1)}% of earnings`;
  $('#res-fuel').textContent        = inr(r.fuelCost);
  $('#res-fuel-liters').textContent = `${r.fuelConsumed.toFixed(2)}L consumed`;

  // Profit card color
  const profitCard = $('#profitCard');
  profitCard.className = `summary-card ${isProfit ? 'profit' : 'expense'}`;
  const profitLabel = profitCard.querySelector('.sc-label');
  const profitVal   = profitCard.querySelector('.sc-value');
  profitLabel.className = `sc-label ${isProfit ? 'profit' : 'expense'}`;
  profitVal.className   = `sc-value ${isProfit ? 'profit' : 'expense'}`;

  // Per-unit stats
  $('#res-per-ride').textContent  = inr(r.earningsPerRide);
  $('#res-per-km').textContent    = `₹${r.earningsPerKm.toFixed(1)}`;
  $('#res-per-hour').textContent  = inr(r.earningsPerHour);

  // Breakdown list
  $('#bd-gross').textContent        = inr(r.grossEarnings);
  $('#bd-commission').textContent   = `-${inr(r.commissionAmount)}`;
  $('#bd-net-commission').textContent = inr(r.netAfterCommission);
  $('#bd-fuel').textContent         = `-${inr(r.fuelCost)}`;
  $('#bd-expenses').textContent     = `-${inr(r.totalExpenses)}`;
  $('#bd-profit').textContent       = inr(r.finalProfit);
  $('#bd-profit').className         = `breakdown-value ${isProfit ? 'green' : 'red'}`;

  // Break-even
  $('#res-breakeven').textContent = r.breakevenRides;
  const beProgress = r.totalRides > 0 ? clamp((r.totalRides / r.breakevenRides) * 100, 0, 100) : 0;
  const beBar = $('#breakevenBar');
  beBar.style.width = `${beProgress.toFixed(0)}%`;
  beBar.className = `progress-fill ${r.totalRides >= r.breakevenRides ? 'green' : 'amber'}`;
  $('#breakevenStatus').textContent = r.totalRides >= r.breakevenRides
    ? `✅ Break-even reached (${r.totalRides} rides done)`
    : `⚠️ Need ${r.breakevenRides - r.totalRides} more rides to break even`;

  // Insights
  renderInsights(r);

  // Show results
  $('#resultsSection').style.display = 'block';
  setTimeout(() => {
    $('#resultsSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 100);
}

// ═══════════════════════════════════════════
//  INSIGHTS ENGINE
// ═══════════════════════════════════════════
function renderInsights(r) {
  const list = $('#insightsList');
  list.innerHTML = '';
  const insights = generateInsights(r);

  insights.forEach(ins => {
    const div = document.createElement('div');
    div.className = `insight-banner ${ins.type}`;
    div.innerHTML = `<span class="insight-icon">${ins.icon}</span><span class="insight-text">${ins.text}</span>`;
    list.appendChild(div);
  });
}

function generateInsights(r) {
  const insights = [];
  const fuelPct     = r.grossEarnings > 0 ? (r.fuelCost / r.grossEarnings) * 100 : 0;
  const commPct     = r.grossEarnings > 0 ? (r.commissionAmount / r.grossEarnings) * 100 : 0;
  const expPct      = r.grossEarnings > 0 ? (r.totalExpenses / r.grossEarnings) * 100 : 0;

  // Profit level
  if (r.finalProfit >= 1500) {
    insights.push({ type: 'good', icon: '🌟', text: `<strong>Excellent day!</strong> Profit of ${inr(r.finalProfit)} is well above ₹1,500 target. Great work!` });
  } else if (r.finalProfit >= 800) {
    insights.push({ type: 'info', icon: '👍', text: `<strong>Good day.</strong> Profit of ${inr(r.finalProfit)}. Aim for ₹1,500+ by increasing rides or peak-hour earnings.` });
  } else if (r.finalProfit >= 0) {
    insights.push({ type: 'warn', icon: '⚠️', text: `<strong>Below average day.</strong> Profit of ${inr(r.finalProfit)}. Try to optimize fuel usage and work more peak hours.` });
  } else {
    insights.push({ type: 'bad', icon: '🔴', text: `<strong>Loss day!</strong> You spent ${inr(Math.abs(r.finalProfit))} more than you earned. Check expenses and commission.` });
  }

  // Fuel warning
  if (fuelPct > 20) {
    insights.push({ type: 'warn', icon: '⛽', text: `<strong>High fuel cost:</strong> Fuel is consuming ${fuelPct.toFixed(1)}% of your earnings (recommended: below 20%). Consider a better mileage bike or shorter routes.` });
  }

  // Commission warning
  if (commPct > 25) {
    insights.push({ type: 'warn', icon: '💸', text: `<strong>Commission above 25%:</strong> Platform is taking ${commPct.toFixed(1)}% (${inr(r.commissionAmount)}). Consider switching to a lower-commission platform.` });
  }

  // Per-ride earnings
  if (r.earningsPerRide > 0 && r.earningsPerRide < 40) {
    insights.push({ type: 'warn', icon: '🏍️', text: `<strong>Low earnings per ride:</strong> ${inr(r.earningsPerRide)}/ride. Focus on longer trips or surge pricing hours.` });
  }

  // Hourly earnings
  if (r.earningsPerHour > 150) {
    insights.push({ type: 'good', icon: '⏱️', text: `<strong>Strong hourly rate:</strong> ${inr(r.earningsPerHour)}/hour. You are maximizing your time efficiently.` });
  }

  // Break-even insight
  if (r.totalRides > 0 && r.totalRides < r.breakevenRides) {
    insights.push({ type: 'bad', icon: '🎯', text: `<strong>Not break-even yet.</strong> You need ${r.breakevenRides} rides to cover expenses. You have done ${r.totalRides} rides.` });
  }

  return insights;
}

// ═══════════════════════════════════════════
//  HISTORY RENDERING
// ═══════════════════════════════════════════
function getFilteredRecords(period) {
  const all = loadRecords();
  const now = new Date();

  if (period === 'week') {
    const weekAgo = new Date(now);
    weekAgo.setDate(weekAgo.getDate() - 7);
    return all.filter(r => new Date(r.date) >= weekAgo);
  }
  if (period === 'month') {
    const monthAgo = new Date(now);
    monthAgo.setDate(monthAgo.getDate() - 30);
    return all.filter(r => new Date(r.date) >= monthAgo);
  }
  return all;
}

function renderHistory() {
  const records = getFilteredRecords(currentPeriod);
  const list = $('#recordsList');
  const empty = $('#historyEmpty');
  const summaryCard = $('#historySummaryCard');

  list.innerHTML = '';

  if (records.length === 0) {
    empty.style.display = 'block';
    summaryCard.style.display = 'none';
    return;
  }

  empty.style.display = 'none';
  summaryCard.style.display = 'block';

  // Summary stats
  const totalProfit   = records.reduce((s, r) => s + (r.finalProfit || 0), 0);
  const totalRides    = records.reduce((s, r) => s + (r.totalRides || 0), 0);
  const totalExp      = records.reduce((s, r) => s + (r.fuelCost || 0) + (r.totalExpenses || 0), 0);
  const avgDaily      = totalProfit / records.length;

  $('#hist-total-profit').textContent = inr(totalProfit);
  $('#hist-days-count').textContent   = `${records.length} days`;
  $('#hist-avg-daily').textContent    = inr(avgDaily);
  $('#hist-total-rides').textContent  = totalRides.toLocaleString('en-IN');
  $('#hist-total-exp').textContent    = inr(totalExp);

  // Render chart
  renderHistoryChart(records);

  // Render record cards (show newest first)
  records.forEach(r => {
    const profit = r.finalProfit || 0;
    const level = profit >= 1500 ? 'good' : profit >= 500 ? 'avg' : 'bad';
    const badge = profit >= 1500 ? '🌟 Excellent' : profit >= 500 ? '👍 Good' : '⚠️ Low';

    const card = document.createElement('div');
    card.className = 'record-card';
    card.innerHTML = `
      <div>
        <div class="record-date">${formatDate(r.date)}</div>
        <div class="record-profit ${profit >= 0 ? 'green' : 'red'}">${inr(profit)}</div>
        <div class="record-rides">${r.totalRides || 0} rides · ${r.distanceKm || 0} km</div>
      </div>
      <div class="record-meta">
        <div class="badge ${level}">${badge}</div>
        <div style="font-size:12px; color:var(--text-muted);">Fuel: ${inr(r.fuelCost || 0)}</div>
        <button class="btn-danger" style="margin-top:8px; padding:4px 10px; height:30px; font-size:11px;" data-delete="${r.date}">🗑️</button>
      </div>
    `;
    // Profit color fix inline
    const profitEl = card.querySelector('.record-profit');
    profitEl.style.color = profit >= 0 ? 'var(--green-700)' : 'var(--red-700)';
    card.querySelector('[data-delete]').addEventListener('click', (e) => {
      e.stopPropagation();
      if (confirm('Delete this record?')) deleteRecord(r.date);
    });
    list.appendChild(card);
  });
}

function renderHistoryChart(records) {
  const sorted = [...records].sort((a, b) => a.date.localeCompare(b.date)).slice(-14);
  const labels  = sorted.map(r => formatDate(r.date));
  const profits = sorted.map(r => Math.round(r.finalProfit || 0));
  const isDark  = document.documentElement.getAttribute('data-theme') === 'dark'
                  || (document.documentElement.getAttribute('data-theme') !== 'light'
                      && window.matchMedia('(prefers-color-scheme: dark)').matches);

  const textColor  = isDark ? '#94a3b8' : '#64748b';
  const gridColor  = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
  const barColors  = profits.map(p => p >= 0 ? 'rgba(34,197,94,0.75)' : 'rgba(239,68,68,0.75)');
  const barBorders = profits.map(p => p >= 0 ? '#16a34a' : '#dc2626');

  if (historyChart) {
    historyChart.destroy();
    historyChart = null;
  }

  const ctx = document.getElementById('historyChart').getContext('2d');
  historyChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Daily Profit',
        data: profits,
        backgroundColor: barColors,
        borderColor: barBorders,
        borderWidth: 1.5,
        borderRadius: 4,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => `₹${ctx.raw.toLocaleString('en-IN')}`,
          },
        },
      },
      scales: {
        x: {
          ticks: { color: textColor, font: { size: 10 }, maxRotation: 45 },
          grid: { display: false },
        },
        y: {
          ticks: {
            color: textColor, font: { size: 10 },
            callback: v => `₹${Math.abs(v).toLocaleString('en-IN')}`,
          },
          grid: { color: gridColor },
        },
      },
    },
  });
}

// ═══════════════════════════════════════════
//  CSV EXPORT
// ═══════════════════════════════════════════
function exportCSV() {
  const records = loadRecords();
  if (!records.length) { showToast('⚠️ No records to export'); return; }

  const headers = [
    'Date','Platform','Total Rides','Hours Worked','Distance (km)',
    'Gross Earnings (₹)','Commission (₹)','Commission %',
    'Net After Commission (₹)','Fuel Cost (₹)','Fuel Consumed (L)',
    'Maintenance (₹)','Mobile Data (₹)','Other Expenses (₹)',
    'Total Expenses (₹)','Final Profit (₹)',
    'Per Ride (₹)','Per KM (₹)','Per Hour (₹)',
  ];

  const rows = records.map(r => [
    r.date, r.platform || '', r.totalRides || 0, r.hoursWorked || 0, r.distanceKm || 0,
    (r.grossEarnings || 0).toFixed(2), (r.commissionAmount || 0).toFixed(2), (r.commissionPct || 0).toFixed(1),
    (r.netAfterCommission || 0).toFixed(2), (r.fuelCost || 0).toFixed(2), (r.fuelConsumed || 0).toFixed(2),
    (r.maintenance || 0).toFixed(2), (r.mobileData || 0).toFixed(2), (r.otherExpenses || 0).toFixed(2),
    (r.totalExpenses || 0).toFixed(2), (r.finalProfit || 0).toFixed(2),
    (r.earningsPerRide || 0).toFixed(2), (r.earningsPerKm || 0).toFixed(2), (r.earningsPerHour || 0).toFixed(2),
  ]);

  const csv = [headers, ...rows].map(row => row.join(',')).join('\n');
  downloadFile('bike_taxi_earnings.csv', csv, 'text/csv');
  showToast('📄 CSV exported!');
}

// ═══════════════════════════════════════════
//  JSON BACKUP & RESTORE
// ═══════════════════════════════════════════
function exportJSON() {
  const data = {
    version: 1,
    exportDate: new Date().toISOString(),
    settings,
    records: loadRecords(),
  };
  downloadFile('bike_taxi_backup.json', JSON.stringify(data, null, 2), 'application/json');
  showToast('💾 Backup saved!');
}

function restoreJSON(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);
      if (!data.records || !Array.isArray(data.records)) throw new Error('Invalid format');
      if (confirm(`Restore ${data.records.length} records? This will overwrite existing data.`)) {
        saveRecords(data.records);
        if (data.settings) {
          settings = { ...DEFAULT_SETTINGS, ...data.settings };
          saveSettingsData();
          initSettings();
        }
        renderHistory();
        updateStorageInfo();
        showToast(`✅ Restored ${data.records.length} records`);
      }
    } catch (err) {
      showToast('❌ Invalid backup file');
    }
  };
  reader.readAsText(file);
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ═══════════════════════════════════════════
//  QUICK FUEL CALCULATOR
// ═══════════════════════════════════════════
function calcFuelCost() {
  const dist  = num('#fc-distance');
  const mil   = num('#fc-mileage') || 45;
  const price = num('#fc-price') || 103;

  if (!dist) { showToast('⚠️ Enter trip distance'); return; }

  const liters = dist / mil;
  const cost   = liters * price;

  $('#fuelCostAmount').textContent = inr(cost);
  $('#fuelCostSub').textContent    = `${liters.toFixed(2)}L of petrol needed`;
  $('#fuelResult').classList.add('show');
}

// ═══════════════════════════════════════════
//  MONTHLY PROJECTOR
// ═══════════════════════════════════════════
function calcProjection() {
  const daily = num('#proj-daily');
  const days  = num('#proj-days') || 26;

  if (!daily) { showToast('⚠️ Enter your daily profit'); return; }

  const weekly  = daily * 6;
  const monthly = daily * days;
  const yearly  = daily * 312; // ~26 days × 12 months
  const hourly  = daily / 8;

  $('#proj-weekly').textContent    = inr(weekly);
  $('#proj-monthly').textContent   = inr(monthly);
  $('#proj-monthly-sub').textContent = `${days} working days`;
  $('#proj-yearly').textContent    = inr(yearly);
  $('#proj-hourly').textContent    = `${inr(hourly)}/hr`;

  $('#projectionResult').style.display = 'block';
}

// ═══════════════════════════════════════════
//  STORAGE INFO
// ═══════════════════════════════════════════
function updateStorageInfo() {
  const records = loadRecords();
  const bytes   = new Blob([JSON.stringify(records)]).size;
  $('#recordCount').textContent = records.length;
  $('#storageUsed').textContent = bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

// ═══════════════════════════════════════════
//  SETTINGS INIT
// ═══════════════════════════════════════════
function initSettings() {
  // Theme
  applyTheme(settings.theme);

  // Auto-save toggle
  const autoSave = $('#autoSaveToggle');
  autoSave.classList.toggle('on', settings.autoSave);
  autoSave.setAttribute('aria-checked', settings.autoSave ? 'true' : 'false');

  // Default platform
  $('#defaultPlatform').value = settings.defaultPlatform || '';

  // Preset commission values
  $('#preset-rapido').value  = settings.presets.rapido;
  $('#preset-uber').value    = settings.presets.uber;
  $('#preset-indrive').value = settings.presets.indrive;

  // Apply default platform if set
  if (settings.defaultPlatform) {
    applyPreset(settings.defaultPlatform);
  }

  updateStorageInfo();
}

// ═══════════════════════════════════════════
//  PRESET APPLICATION
// ═══════════════════════════════════════════
function applyPreset(name) {
  const preset = PLATFORM_PRESETS[name];
  if (!preset) return;

  // Use custom commission from settings if saved
  let commission = preset.commission;
  if (name !== 'custom' && settings.presets[name] !== undefined) {
    commission = settings.presets[name];
  }

  $('#commissionPct').value = commission;

  $$('.preset-chip').forEach(chip => {
    chip.classList.toggle('active', chip.dataset.preset === name);
    chip.setAttribute('aria-pressed', chip.dataset.preset === name ? 'true' : 'false');
  });
}

// ═══════════════════════════════════════════
//  NAVIGATION
// ═══════════════════════════════════════════
function navigateTo(pageId) {
  $$('.page').forEach(p => p.classList.remove('active'));
  $$('.nav-tab').forEach(t => t.classList.remove('active'));

  $(`#page-${pageId}`)?.classList.add('active');
  $(`.nav-tab[data-page="${pageId}"]`)?.classList.add('active');

  if (pageId === 'history') renderHistory();
  if (pageId === 'settings') updateStorageInfo();
}

// ═══════════════════════════════════════════
//  EVENT LISTENERS
// ═══════════════════════════════════════════
function initEvents() {
  // Bottom navigation
  $$('.nav-tab').forEach(tab => {
    tab.addEventListener('click', () => navigateTo(tab.dataset.page));
  });

  // Platform presets
  $$('.preset-chip').forEach(chip => {
    chip.addEventListener('click', () => applyPreset(chip.dataset.preset));
  });

  // Main calculate button
  $('#calculateBtn').addEventListener('click', () => {
    const result = calculate();
    if (!result) return;

    lastCalcResult = result;
    renderResults(result);

    // Auto-save if enabled
    if (settings.autoSave) addRecord(result);
  });

  // Save record
  $('#saveRecordBtn').addEventListener('click', () => {
    if (!lastCalcResult) { showToast('⚠️ Calculate first'); return; }
    addRecord(lastCalcResult);
  });

  // Theme toggle button (top nav)
  $('#themeToggleBtn').addEventListener('click', () => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark'
                   || (document.documentElement.getAttribute('data-theme') !== 'light'
                       && window.matchMedia('(prefers-color-scheme: dark)').matches);
    settings.theme = isDark ? 'light' : 'dark';
    applyTheme(settings.theme);
    saveSettingsData();
  });

  // Export CSV (top nav)
  $('#exportBtn').addEventListener('click', exportCSV);

  // History period picker
  $$('.period-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      $$('.period-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentPeriod = btn.dataset.period;
      renderHistory();
    });
  });

  // Clear history
  $('#clearHistoryBtn').addEventListener('click', () => {
    if (confirm('Delete all records for this period?')) {
      const period = currentPeriod;
      const keep = loadRecords().filter(r => {
        const all = getFilteredRecords(period);
        return !all.find(f => f.date === r.date);
      });
      saveRecords(keep);
      renderHistory();
      showToast('🗑️ Records cleared');
    }
  });

  // Import / backup buttons in history
  $('#importBtn').addEventListener('click', () => {
    $('#backupFileInput').click();
  });
  $('#backupFileInput').addEventListener('change', (e) => {
    if (e.target.files[0]) restoreJSON(e.target.files[0]);
    e.target.value = '';
  });

  // Quick fuel calculator
  $('#calcFuelBtn').addEventListener('click', calcFuelCost);

  // Monthly projector
  $('#calcProjectBtn').addEventListener('click', calcProjection);

  // Tools page: CSV export
  $('#exportCsvBtn').addEventListener('click', exportCSV);

  // Tools page: JSON backup
  $('#backupBtn').addEventListener('click', exportJSON);

  // Tools page: restore
  $('#restoreBtn').addEventListener('click', () => $('#restoreFileInput').click());
  $('#restoreFileInput').addEventListener('change', (e) => {
    if (e.target.files[0]) restoreJSON(e.target.files[0]);
    e.target.value = '';
  });

  // Settings: dark mode toggle
  $('#darkModeToggle').addEventListener('click', () => {
    const isDark = $('#darkModeToggle').classList.contains('on');
    settings.theme = isDark ? 'light' : 'dark';
    applyTheme(settings.theme);
    saveSettingsData();
  });

  // Settings: auto-save toggle
  $('#autoSaveToggle').addEventListener('click', () => {
    settings.autoSave = !settings.autoSave;
    $('#autoSaveToggle').classList.toggle('on', settings.autoSave);
    $('#autoSaveToggle').setAttribute('aria-checked', settings.autoSave ? 'true' : 'false');
    saveSettingsData();
    showToast(settings.autoSave ? '✅ Auto-save enabled' : 'Auto-save off');
  });

  // Settings: default platform
  $('#defaultPlatform').addEventListener('change', () => {
    settings.defaultPlatform = $('#defaultPlatform').value;
    saveSettingsData();
  });

  // Settings: save presets
  $('#savePresetsBtn').addEventListener('click', () => {
    settings.presets.rapido  = parseFloat($('#preset-rapido').value) || 20;
    settings.presets.uber    = parseFloat($('#preset-uber').value) || 25;
    settings.presets.indrive = parseFloat($('#preset-indrive').value) || 10;
    saveSettingsData();
    showToast('✅ Presets saved!');
  });

  // Settings: clear all
  $('#clearAllBtn').addEventListener('click', () => {
    if (confirm('This will delete ALL saved data including settings. Are you sure?')) {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(SETTINGS_KEY);
      settings = { ...DEFAULT_SETTINGS };
      applyTheme('auto');
      initSettings();
      renderHistory();
      showToast('🗑️ All data cleared');
    }
  });

  // Auto-fill fuel fields in quick calc from main calc
  $('#calcFuelBtn').addEventListener('focus', () => {
    if (!$('#fc-mileage').value) $('#fc-mileage').value = $('#mileage').value;
    if (!$('#fc-price').value)   $('#fc-price').value   = $('#fuelPrice').value;
  });

  // System dark mode change listener
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (settings.theme === 'auto') applyTheme('auto');
  });
}

// ═══════════════════════════════════════════
//  SERVICE WORKER (PWA)
// ═══════════════════════════════════════════
function registerSW() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {
      /* Service worker registration failed - app still works offline via cache */
    });
  }
}

// ═══════════════════════════════════════════
//  INIT
// ═══════════════════════════════════════════
function init() {
  loadSettings();
  initSettings();
  initEvents();
  registerSW();

  // Pre-fill default values for better UX
  if (!$('#mileage').value) $('#mileage').value = '45';
  if (!$('#fuelPrice').value) $('#fuelPrice').value = '103';
  if (!$('#maintenance').value) $('#maintenance').value = '30';
  if (!$('#mobileData').value) $('#mobileData').value = '10';
  if (!$('#hoursWorked').value) $('#hoursWorked').value = '8';
  if (!$('#commissionPct').value) $('#commissionPct').value = '20';

  console.log('🏍️ Bike Taxi Earnings Calculator initialized');
}

document.addEventListener('DOMContentLoaded', init);
