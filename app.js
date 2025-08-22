/* Lite Fitness Tracker
   Data is stored in localStorage under the key 'ft_data_v1'.
   Import/Export supports JSON (full fidelity) and CSV (for Food/Workouts/Sleep summaries).
*/

const STORAGE_KEY = 'ft_data_v1';

const DEFAULT_DATA = {
  foods: [],
  workouts: [],
  sleeps: [],
  settings: {
    units: 'metric', // 'metric' | 'imperial'
    calorieTarget: 0,
    sleepTarget: 7,
    theme: 'light' // 'auto' | 'light' | 'dark'
  },
  tipsState: {
    index: 0,
    lastDate: '',
    dismissedDates: [],
    favorites: []
  }
};

const TIPS = [
  "Drink a glass of water after waking up.",
  "Prepare tomorrow’s workout clothes the night before.",
  "Add protein to every meal.",
  "Walk for 5 minutes after each meal.",
  "Do a quick mobility routine during work breaks.",
  "Aim for consistent bed and wake times.",
  "Keep phone away from bed for better sleep.",
  "Add veggies to at least two meals today.",
  "Start workouts with 5–10 minutes of warm-up.",
  "Track your progress, not perfection.",
  "Schedule workouts like meetings—non‑negotiable.",
  "If short on time, do 10 minutes. Something beats nothing.",
  "Use smaller plates to avoid overeating.",
  "Do slow, controlled reps for strength work.",
  "Don’t ignore recovery—sleep powers progress.",
  "Hit your daily step goal before dinner.",
  "Protein shake can help on busy days.",
  "Stretch tight areas after training.",
  "Eat mindfully—no screens for one meal today.",
  "Make water your default drink.",
  "Do one extra set on a key lift.",
  "Plank for 60 seconds today.",
  "Practice nasal breathing during easy cardio.",
  "Take the stairs when you can.",
  "Prep a healthy snack to avoid cravings."
];

/* ---------- Utilities ---------- */
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function uid() {
  return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}
function todayISO() {
  const d = new Date();
  return d.toISOString().slice(0, 10);
}
function fmtTime(hhmm) {
  return hhmm || '—';
}
function parseHMToMinutes(hhmm) {
  if (!hhmm) return 0;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}
function minutesToHM(mins) {
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return `${h}h ${m}m`;
}

function toKg(lb) { return lb * 0.45359237; }
function toLb(kg) { return kg / 0.45359237; }
function toKm(mi) { return mi * 1.609344; }
function toMi(km) { return km / 1.609344; }

function getData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : structuredClone(DEFAULT_DATA);
  } catch {
    return structuredClone(DEFAULT_DATA);
  }
}
function saveData(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function setThemeFromSettings() {
  const data = getData();
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const useLight = data.settings.theme === 'light' || (data.settings.theme === 'auto' && !prefersDark);
  document.documentElement.classList.toggle('light', useLight);
}

/* ---------- Initialization ---------- */
document.addEventListener('DOMContentLoaded', () => {
  setThemeFromSettings();
  initTabs();
  initDashboard();
  initFood();
  initWorkout();
  initSleep();
  initSettings();
  bindHeaderActions();
});

/* ---------- Tabs ---------- */
function initTabs() {
  $$('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      $$('.tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const id = btn.dataset.tab;
      $$('.tab-panel').forEach(p => p.classList.remove('active'));
      $('#' + id).classList.add('active');
      // trigger chart resize when switching to dashboard
      if (id === 'dashboard') {
        refreshDashboard();
      }
    });
  });
}

/* ---------- Header Actions (export/import/theme) ---------- */
function bindHeaderActions() {
  $('#themeToggle').addEventListener('click', () => {
    const data = getData();
    const nowLight = !document.documentElement.classList.contains('light');
    document.documentElement.classList.toggle('light', nowLight);
    data.settings.theme = nowLight ? 'light' : 'dark';
    saveData(data);
  });

  const ex = $('#exportBtn'); if (ex) ex.addEventListener('click', exportJSON);
  const im = $('#importFile'); if (im) im.addEventListener('change', (e) => importJSON(e.target.files[0]));
}

/* ---------- Dashboard ---------- */
let caloriesChart, workoutsChart, sleepChart;

function initDashboard() {
  // set default dates for forms elsewhere
  $('#foodDate').value = todayISO();
  $('#foodListDate').value = todayISO();
  $('#strDate').value = todayISO();
  $('#carDate').value = todayISO();
  $('#workoutListDate').value = todayISO();
  $('#sleepDate').value = todayISO();
  $('#sleepListDate').value = todayISO();

  // charts
  const ctxCals = $('#caloriesChart');
  const ctxWo = $('#workoutsChart');
  const ctxSl = $('#sleepChart');

  caloriesChart = new Chart(ctxCals, {
    type: 'bar',
    data: { labels: [], datasets: [{ label: 'Calories', data: [] }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } }
  });
  workoutsChart = new Chart(ctxWo, {
    type: 'bar',
    data: { labels: [], datasets: [{ label: 'Workouts', data: [] }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } } }
  });
  sleepChart = new Chart(ctxSl, {
    type: 'bar',
    data: { labels: [], datasets: [{ label: 'Sleep (h)', data: [] }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } }
  });

  refreshDashboard();
}

function lastNDates(n) {
  const arr = [];
  const d = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const dt = new Date(d);
    dt.setDate(d.getDate() - i);
    arr.push(dt.toISOString().slice(0,10));
  }
  return arr;
}

function refreshDashboard() {
  const data = getData();
  const today = todayISO();

  // Stats
  const todayCals = data.foods.filter(f => f.date === today).reduce((s, f) => s + (Number(f.calories) || 0), 0);
  $('#statCalories').textContent = todayCals;
  const ct = Number(data.settings.calorieTarget) || 0;
  $('#calorieTargetLabel').textContent = ct ? `Target: ${ct} kcal` : '';

  const todayWorkouts = data.workouts.filter(w => w.date === today).length;
  $('#statWorkouts').textContent = todayWorkouts;

  const lastNight = data.sleeps.find(s => s.date === today) || data.sleeps.slice().reverse().find(s => s.date <= today);
  const slMin = lastNight ? Number(lastNight.duration) || diffMinutes(lastNight.start, lastNight.end) : 0;
  $('#statSleep').textContent = (slMin/60).toFixed(1) + 'h';

  $('#statStreak').textContent = calcStreak(data);

  // Charts
  const days = lastNDates(7);
  const calSeries = days.map(d => data.foods.filter(f => f.date === d).reduce((s,f) => s + (Number(f.calories)||0), 0));
  const woSeries = days.map(d => data.workouts.filter(w => w.date === d).length);
  const slSeries = days.map(d => {
    const e = data.sleeps.find(s => s.date === d);
    const mins = e ? (Number(e.duration) || diffMinutes(e.start, e.end)) : 0;
    return +(mins/60).toFixed(2);
  });

  setChartData(caloriesChart, days, calSeries);
  setChartData(workoutsChart, days, woSeries);
  setChartData(sleepChart, days, slSeries);

  // Tip
  setDailyTip();
  renderSavedTips();
}

function setChartData(chart, labels, data) {
  chart.data.labels = labels.map(d => d.slice(5));
  chart.data.datasets[0].data = data;
  chart.update();
}

function diffMinutes(startHM, endHM) {
  const s = parseHMToMinutes(startHM);
  let e = parseHMToMinutes(endHM);
  // handle overnight
  if (e <= s) e += 24 * 60;
  return e - s;
}

function calcStreak(data) {
  let streak = 0;
  let d = new Date();
  while (true) {
    const ds = d.toISOString().slice(0,10);
    const hasFood = data.foods.some(f => f.date === ds);
    const hasWo = data.workouts.some(w => w.date === ds);
    const hasSl = data.sleeps.some(s => s.date === ds);
    if (hasFood && hasWo && hasSl) {
      streak++;
      d.setDate(d.getDate() - 1);
    } else break;
  }
  return streak;
}

/* ---------- Food ---------- */
function initFood() {
  $('#foodForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const data = getData();
    const entry = {
      id: uid(),
      date: $('#foodDate').value || todayISO(),
      time: $('#foodTime').value || '',
      name: $('#foodName').value.trim(),
      category: $('#foodCategory').value,
      calories: Number($('#foodCalories').value) || 0,
      protein: Number($('#foodProtein').value) || 0,
      carbs: Number($('#foodCarbs').value) || 0,
      fat: Number($('#foodFat').value) || 0,
      notes: $('#foodNotes').value.trim()
    };
    data.foods.push(entry);
    saveData(data);
    e.target.reset();
    $('#foodDate').value = todayISO();
    renderFoodList();
    refreshDashboard();
  });

  $('#foodListDate').addEventListener('change', renderFoodList);
  $('#foodSearch').addEventListener('input', renderFoodList);
  renderFoodList();
}

function renderFoodList() {
  const data = getData();
  const d = $('#foodListDate').value || todayISO();
  const q = ($('#foodSearch').value || '').toLowerCase();
  const list = $('#foodList');
  list.innerHTML = '';
  const items = data.foods
    .filter(f => f.date === d && (!q || f.name.toLowerCase().includes(q)))
    .sort((a,b) => (a.time||'').localeCompare(b.time||''));

  let totalC=0, p=0,c=0,f=0;
  for (const it of items) {
    totalC += Number(it.calories)||0; p += Number(it.protein)||0; c += Number(it.carbs)||0; f += Number(it.fat)||0;
    const li = document.createElement('li');
    const left = document.createElement('div');
    left.innerHTML = `<strong>${it.name}</strong><div class="meta">${it.category} · ${fmtTime(it.time)} · ${it.calories} kcal</div>`;
    const right = document.createElement('div');
    right.className = 'row-actions';
    const del = document.createElement('button'); del.textContent = 'Delete';
    del.addEventListener('click', () => { deleteEntry('foods', it.id); renderFoodList(); refreshDashboard(); });
    right.appendChild(del);
    li.appendChild(left); li.appendChild(right);
    list.appendChild(li);
  }
  $('#foodTotals').textContent = items.length
    ? `Totals: ${totalC} kcal · Protein ${p.toFixed(1)}g · Carbs ${c.toFixed(1)}g · Fat ${f.toFixed(1)}g`
    : 'No entries for selected date.';
}

/* ---------- Workout ---------- */
function initWorkout() {
  // segmented control
  $$('.seg').forEach(btn => {
    btn.addEventListener('click', () => {
      $$('.seg').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const t = btn.dataset.type;
      $('#strengthForm').classList.toggle('hidden', t !== 'strength');
      $('#cardioForm').classList.toggle('hidden', t !== 'cardio');
    });
  });

  $('#strengthForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const data = getData();
    const units = data.settings.units;
    let weight = Number($('#strWeight').value) || 0;
    if (units === 'imperial') weight = toKg(weight);
    const entry = {
      id: uid(),
      type: 'strength',
      date: $('#strDate').value || todayISO(),
      time: $('#strTime').value || '',
      exercise: $('#strExercise').value.trim(),
      group: $('#strGroup').value.trim(),
      sets: Number($('#strSets').value) || 0,
      reps: Number($('#strReps').value) || 0,
      weightKg: weight,
      rpe: Number($('#strRpe').value) || null,
      notes: $('#strNotes').value.trim()
    };
    data.workouts.push(entry);
    saveData(data);
    e.target.reset();
    $('#strDate').value = todayISO();
    renderWorkoutList();
    refreshDashboard();
  });

  $('#cardioForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const data = getData();
    const units = data.settings.units;
    let dist = Number($('#carDistance').value) || 0;
    if (units === 'imperial') dist = toKm(dist);
    const entry = {
      id: uid(),
      type: 'cardio',
      date: $('#carDate').value || todayISO(),
      time: $('#carTime').value || '',
      activity: $('#carActivity').value.trim(),
      durationMin: Number($('#carDuration').value) || 0,
      distanceKm: dist,
      rpe: Number($('#carRpe').value) || null,
      notes: $('#carNotes').value.trim()
    };
    data.workouts.push(entry);
    saveData(data);
    e.target.reset();
    $('#carDate').value = todayISO();
    renderWorkoutList();
    refreshDashboard();
  });

  $('#workoutListDate').addEventListener('change', renderWorkoutList);
  $('#workoutSearch').addEventListener('input', renderWorkoutList);

  renderWorkoutList();
  updateUnitLabels();
}

function renderWorkoutList() {
  const data = getData();
  const units = data.settings.units;
  const d = $('#workoutListDate').value || todayISO();
  const q = ($('#workoutSearch').value || '').toLowerCase();
  const list = $('#workoutList');
  list.innerHTML = '';
  const items = data.workouts
    .filter(w => w.date === d && (!q || JSON.stringify(w).toLowerCase().includes(q)))
    .sort((a,b) => (a.time||'').localeCompare(b.time||''));

  for (const w of items) {
    const li = document.createElement('li');
    const left = document.createElement('div');
    if (w.type === 'strength') {
      const weight = units === 'imperial' ? `${toLb(w.weightKg).toFixed(1)} lb` : `${w.weightKg.toFixed(1)} kg`;
      left.innerHTML = `<strong>${w.exercise}</strong>
        <div class="meta">Strength · ${fmtTime(w.time)} · ${w.sets}×${w.reps} @ ${weight}${w.rpe?` · RPE ${w.rpe}`:''}</div>`;
    } else {
      const dist = w.distanceKm ? (units==='imperial' ? `${toMi(w.distanceKm).toFixed(2)} mi` : `${w.distanceKm.toFixed(2)} km`) : '';
      left.innerHTML = `<strong>${w.activity}</strong>
        <div class="meta">Cardio · ${fmtTime(w.time)} · ${w.durationMin} min${dist?` · ${dist}`:''}${w.rpe?` · RPE ${w.rpe}`:''}</div>`;
    }
    const right = document.createElement('div');
    right.className = 'row-actions';
    const del = document.createElement('button'); del.textContent = 'Delete';
    del.addEventListener('click', () => { deleteEntry('workouts', w.id); renderWorkoutList(); refreshDashboard(); });
    right.appendChild(del);
    li.appendChild(left); li.appendChild(right);
    list.appendChild(li);
  }
}

function updateUnitLabels() {
  const data = getData();
  $('#weightUnitLabel').textContent = data.settings.units === 'imperial' ? 'lb' : 'kg';
  $('#distanceUnitLabel').textContent = data.settings.units === 'imperial' ? 'mi' : 'km';
}

/* ---------- Sleep ---------- */
function initSleep() {
  $('#sleepForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const entry = {
      id: uid(),
      date: $('#sleepDate').value || todayISO(),
      start: $('#sleepStart').value,
      end: $('#sleepEnd').value,
      duration: diffMinutes($('#sleepStart').value, $('#sleepEnd').value),
      quality: Number($('#sleepQuality').value) || null,
      notes: $('#sleepNotes').value.trim()
    };
    const data = getData();
    data.sleeps = data.sleeps.filter(s => s.date !== entry.date); // keep one per night (latest wins)
    data.sleeps.push(entry);
    saveData(data);
    e.target.reset();
    $('#sleepDate').value = todayISO();
    renderSleepList();
    refreshDashboard();
  });

  $('#sleepListDate').addEventListener('change', renderSleepList);
  renderSleepList();
}

function renderSleepList() {
  const data = getData();
  const d = $('#sleepListDate').value || todayISO();
  const list = $('#sleepList');
  list.innerHTML = '';
  const items = data.sleeps
    .filter(s => s.date === d)
    .sort((a,b) => (a.start||'').localeCompare(b.start||''));

  for (const s of items) {
    const li = document.createElement('li');
    const left = document.createElement('div');
    left.innerHTML = `<strong>${s.start} → ${s.end}</strong>
      <div class="meta">${(s.duration/60).toFixed(1)} h${s.quality?` · Quality ${s.quality}/5`:''}</div>`;
    const right = document.createElement('div');
    right.className = 'row-actions';
    const del = document.createElement('button'); del.textContent = 'Delete';
    del.addEventListener('click', () => { deleteEntry('sleeps', s.id); renderSleepList(); refreshDashboard(); });
    right.appendChild(del);
    li.appendChild(left); li.appendChild(right);
    list.appendChild(li);
  }
}

/* ---------- Settings ---------- */
function initSettings() {
  const data = getData();
  $('#unitsSelect').value = data.settings.units;
  $('#calorieTarget').value = data.settings.calorieTarget || '';
  $('#sleepTarget').value = data.settings.sleepTarget || '';

  $('#settingsForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const d = getData();
    d.settings.units = $('#unitsSelect').value;
    d.settings.calorieTarget = Number($('#calorieTarget').value) || 0;
    d.settings.sleepTarget = Number($('#sleepTarget').value) || 7;
    saveData(d);
    updateUnitLabels();
    refreshDashboard();
  });

  $('#exportJsonBtn').addEventListener('click', exportJSON);
  $('#exportCsvBtn').addEventListener('click', exportCSVAll);
  $('#importJsonSettings').addEventListener('change', (e) => importJSON(e.target.files[0]));
  $('#deleteAllBtn').addEventListener('click', () => {
    if (confirm('Delete ALL data? This cannot be undone.')) {
      localStorage.removeItem(STORAGE_KEY);
      location.reload();
    }
  });
}

/* ---------- CRUD helpers ---------- */
function deleteEntry(collection, id) {
  const data = getData();
  data[collection] = data[collection].filter(x => x.id !== id);
  saveData(data);
}

/* ---------- Daily Tip ---------- */
function setDailyTip() {
  const data = getData();
  const t = todayISO();
  if (data.tipsState.lastDate !== t) {
    // new day
    data.tipsState.lastDate = t;
    if (!data.tipsState.dismissedDates.includes(t)) {
      data.tipsState.index = (data.tipsState.index + 1) % TIPS.length;
    }
    saveData(data);
  }
  const dismissed = data.tipsState.dismissedDates.includes(t);
  const text = dismissed ? "Tip dismissed for today." : TIPS[data.tipsState.index];
  $('#tipText').textContent = text;

  $('#dismissTipBtn').onclick = () => {
    const d2 = getData();
    if (!d2.tipsState.dismissedDates.includes(t)) {
      d2.tipsState.dismissedDates.push(t);
      saveData(d2);
      setDailyTip();
    }
  };
  $('#saveTipBtn').onclick = () => {
    const d2 = getData();
    const tip = TIPS[d2.tipsState.index];
    if (!d2.tipsState.favorites.includes(tip)) {
      d2.tipsState.favorites.push(tip);
      saveData(d2);
      renderSavedTips();
    }
  };
}

function renderSavedTips() {
  const ul = $('#savedTips');
  const favs = getData().tipsState.favorites;
  ul.innerHTML = '';
  favs.forEach(t => {
    const li = document.createElement('li');
    li.textContent = t;
    ul.appendChild(li);
  });
}

/* ---------- Export / Import ---------- */
function download(filename, text) {
  const blob = new Blob([text], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function exportJSON() {
  const data = getData();
  const payload = JSON.stringify(data, null, 2);
  const stamp = new Date().toISOString().slice(0,19).replace(/[:T]/g,'-');
  download(`fitness-tracker-export-${stamp}.json`, payload);
}

function rowsToCSV(rows, headers) {
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return (s.includes(',') || s.includes('"') || s.includes('\n')) ? '"' + s.replace(/"/g,'""') + '"' : s;
  };
  const header = headers.join(',');
  const body = rows.map(r => headers.map(h => esc(r[h])).join(',')).join('\n');
  return header + '\n' + body + '\n';
}

function exportCSVAll() {
  const data = getData();
  const foods = data.foods.map(f => ({
    id: f.id, date: f.date, time: f.time, name: f.name, category: f.category,
    calories: f.calories, protein: f.protein, carbs: f.carbs, fat: f.fat, notes: f.notes
  }));
  const workouts = data.workouts.map(w => ({
    id: w.id, date: w.date, time: w.time, type: w.type,
    exercise: w.type==='strength'?w.exercise:'',
    group: w.type==='strength'?w.group:'',
    sets: w.type==='strength'?w.sets:'',
    reps: w.type==='strength'?w.reps:'',
    weightKg: w.type==='strength'?w.weightKg:'',
    activity: w.type==='cardio'?w.activity:'',
    durationMin: w.type==='cardio'?w.durationMin:'',
    distanceKm: w.type==='cardio'?w.distanceKm:'',
    rpe: w.rpe||'',
    notes: w.notes||''
  }));
  const sleeps = data.sleeps.map(s => ({
    id: s.id, date: s.date, start: s.start, end: s.end, durationMin: s.duration, quality: s.quality||'', notes: s.notes||''
  }));

  const zipParts = [];
  zipParts.push({ name: 'foods.csv', content: rowsToCSV(foods, ['id','date','time','name','category','calories','protein','carbs','fat','notes']) });
  zipParts.push({ name: 'workouts.csv', content: rowsToCSV(workouts, ['id','date','time','type','exercise','group','sets','reps','weightKg','activity','durationMin','distanceKm','rpe','notes']) });
  zipParts.push({ name: 'sleeps.csv', content: rowsToCSV(sleeps, ['id','date','start','end','durationMin','quality','notes']) });

  // Make a simple multi-file download by concatenating with markers (browser zip requires more code).
  // To keep it single-click, we’ll create a text bundle.
  const bundle = zipParts.map(p => `--- ${p.name} ---\n` + p.content).join('\n');
  const stamp = new Date().toISOString().slice(0,19).replace(/[:T]/g,'-');
  download(`fitness-tracker-csv-${stamp}.txt`, bundle);
}

async function importJSON(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const incoming = JSON.parse(text);
    if (!incoming || typeof incoming !== 'object') throw new Error('Invalid JSON');

    const behavior = (document.querySelector('input[name="dupBehavior"]:checked')||{}).value || 'skip';
    const current = getData();

    // Merge arrays with simple duplicate handling by id
    const merge = (curArr, incArr) => {
      const byId = new Map(curArr.map(x => [x.id, x]));
      let added=0, replaced=0, skipped=0;
      for (const e of (incArr||[])) {
        if (!e || !e.id) { // if no id, generate one and add
          e.id = uid(); curArr.push(e); added++; continue;
        }
        const exists = byId.has(e.id);
        if (!exists) {
          curArr.push(e); added++;
        } else if (behavior === 'replace') {
          const idx = curArr.findIndex(x => x.id === e.id);
          curArr[idx] = e; replaced++;
        } else if (behavior === 'keep') {
          curArr.push({ ...e, id: uid() }); added++;
        } else {
          skipped++;
        }
      }
      return {added, replaced, skipped};
    };

    const r1 = merge(current.foods, incoming.foods);
    const r2 = merge(current.workouts, incoming.workouts);
    const r3 = merge(current.sleeps, incoming.sleeps);

    // Settings: keep current, but import if missing
    current.settings.units = current.settings.units || incoming.settings?.units || 'metric';
    if (!current.settings.calorieTarget && incoming.settings?.calorieTarget) current.settings.calorieTarget = incoming.settings.calorieTarget;
    if (!current.settings.sleepTarget && incoming.settings?.sleepTarget) current.settings.sleepTarget = incoming.settings.sleepTarget;

    // Tips favorites merge (unique)
    const favs = new Set([...(current.tipsState.favorites||[]), ...((incoming.tipsState&&incoming.tipsState.favorites)||[])]);
    current.tipsState.favorites = Array.from(favs);

    saveData(current);
    alert(`Import complete.\nFoods: +${r1.added} (replaced ${r1.replaced}, skipped ${r1.skipped})\nWorkouts: +${r2.added} (replaced ${r2.replaced}, skipped ${r2.skipped})\nSleep: +${r3.added} (replaced ${r3.replaced}, skipped ${r3.skipped})`);
    refreshDashboard();
    renderFoodList();
    renderWorkoutList();
    renderSleepList();
  } catch (err) {
    alert('Import failed: ' + err.message);
  } finally {
    // clear file inputs
    const inputs = ['#importFile', '#importJsonSettings'];
    inputs.forEach(sel => { const el = document.querySelector(sel); if (el) el.value=''; });
  }
}