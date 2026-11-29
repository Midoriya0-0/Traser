import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  doc,
  setDoc,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const STORAGE_KEY = 'my_tracker_v3_data';
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyAP--3idGqjgM12JZg8fi2BLY9WM2yJH7E",
  authDomain: "traser-d47bb.firebaseapp.com",
  projectId: "traser-d47bb",
  storageBucket: "traser-d47bb.firebasestorage.app",
  messagingSenderId: "957268336110",
  appId: "1:957268336110:web:835737ed942bf9baf342ff",
  measurementId: "G-RWZP2SL73X"
};
// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const todayStr = () => new Date().toISOString().split('T')[0];

const emptyInitialData = () => ({
  habits: [
    { id: 'h1', title: 'Study 4+ Hours' },
    { id: 'h2', title: 'Coding / DSA Practice' },
    { id: 'h3', title: 'Daily Revision' },
    { id: 'h4', title: 'Workout / Exercise' }
  ],
  habitLogs: {},
  tasks: []
});

function loadInitialData() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return JSON.parse(saved);
  } catch (e) {
    console.error(e);
  }
  return emptyInitialData();
}

window.state = {
  data: loadInitialData(),
  analyticsMode: 'daily',
  customSubMode: 'range',
  selectedAnalyticsDate: todayStr(),
  calMonth: new Date(),
  selectedCalDate: todayStr(),
  chartInstance: null,
  fbApp: null,
  auth: null,
  db: null,
  user: null,
  confirmationResult: null,
  unsubscribeSnapshot: null,
  deferredPrompt: null
};

async function persistData() {
  const userKey = state.user ? `${STORAGE_KEY}_${state.user.uid}` : STORAGE_KEY;
  localStorage.setItem(userKey, JSON.stringify(state.data));

  if (state.db && state.user) {
    try {
      await setDoc(doc(state.db, 'users', state.user.uid), {
        trackerData: state.data,
        updatedAt: new Date().toISOString()
      }, { merge: true });
    } catch (err) {
      console.error('Firestore sync error:', err);
    }
  }
  refreshAllViews();
}

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2500);
}

window.switchTab = function(tab) {
  document.querySelectorAll('.view-section').forEach(el => el.classList.remove('active'));
  document.getElementById('view-' + tab).classList.add('active');
  document.querySelectorAll('.nav-btn, .mob-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  const titles = {
    dashboard: 'Dashboard',
    tasks: 'Daily Tasks',
    analytics: 'Performance Analytics',
    calendar: 'Calendar',
    settings: 'Settings & Cloud'
  };
  document.getElementById('pageTitle').textContent = titles[tab] || 'MY TRACKER';
  if (tab === 'analytics') renderAnalytics();
  if (tab === 'calendar') renderCalendar();
};

document.querySelectorAll('.nav-btn, .mob-btn').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

window.setTheme = function(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('my_tracker_theme', theme);
  if (state.chartInstance) renderAnalytics();
};
window.toggleTheme = function() {
  const cur = document.documentElement.getAttribute('data-theme');
  setTheme(cur === 'dark' ? 'light' : 'dark');
};
const savedTheme = localStorage.getItem('my_tracker_theme');
if (savedTheme) document.documentElement.setAttribute('data-theme', savedTheme);

// --- SAMPLE STARTER TASKS ---
window.loadSampleStarterTasks = function() {
  const today = todayStr();
  state.data.tasks.push(
    {
      id: 't_' + Date.now() + '_1',
      title: 'College Study',
      date: today,
      priority: 'High',
      startTime: '09:00',
      endTime: '12:00',
      notes: 'Complete lab file & assignments',
      subtasks: [
        { id: 's1', title: 'Mathematics', completed: true },
        { id: 's2', title: 'Physics', completed: false }
      ]
    },
    {
      id: 't_' + Date.now() + '_2',
      title: 'Coding & DSA',
      date: today,
      priority: 'Medium',
      startTime: '17:00',
      endTime: '18:30',
      notes: 'Solve 3 practice problems',
      subtasks: [
        { id: 's3', title: 'Arrays & Strings', completed: true },
        { id: 's4', title: 'Recursion', completed: false }
      ]
    }
  );
  persistData();
  showToast('Sample tasks loaded!');
};

// --- MOVE PENDING TASKS TO TODAY ---
window.movePendingToToday = function() {
  const today = todayStr();
  let movedCount = 0;
  state.data.tasks.forEach(t => {
    if (t.date < today) {
      const subs = t.subtasks || [];
      const hasPending = subs.length > 0 ? subs.some(s => !s.completed) : !t.completed;
      if (hasPending) {
        t.date = today;
        movedCount++;
      }
    }
  });
  if (movedCount === 0) {
    showToast('No past pending tasks found!');
    return;
  }
  persistData();
  showToast(`Moved ${movedCount} pending task(s) to today!`);
};

// --- JSON BACKUP EXPORT & IMPORT ---
window.exportBackupJSON = function() {
  const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `MY_TRACKER_Backup_${todayStr()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Backup JSON downloaded!');
};

window.importBackupJSON = function(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (parsed && Array.isArray(parsed.tasks) && Array.isArray(parsed.habits)) {
        state.data = parsed;
        persistData();
        showToast('Backup restored successfully!');
      } else {
        showToast('Invalid backup file format!');
      }
    } catch (err) {
      showToast('Error reading JSON file!');
    }
  };
  reader.readAsText(file);
};

// --- HABITS ---
window.addDailyHabit = function(inputId) {
  const inp = document.getElementById(inputId);
  const val = inp.value.trim();
  if (!val) return;
  if (state.data.habits.some(h => h.title.toLowerCase() === val.toLowerCase())) {
    showToast('Checkbox already exists!');
    return;
  }
  state.data.habits.push({ id: 'h_' + Date.now(), title: val });
  inp.value = '';
  persistData();
  showToast('Daily checkbox added');
};

window.toggleHabitForDate = function(dateStr, habitId) {
  if (!state.data.habitLogs[dateStr]) state.data.habitLogs[dateStr] = [];
  const idx = state.data.habitLogs[dateStr].indexOf(habitId);
  if (idx > -1) state.data.habitLogs[dateStr].splice(idx, 1);
  else state.data.habitLogs[dateStr].push(habitId);
  persistData();
};

window.deleteHabit = function(e, habitId) {
  e.stopPropagation();
  if (!confirm('Delete this daily checkbox across all days?')) return;
  state.data.habits = state.data.habits.filter(h => h.id !== habitId);
  Object.keys(state.data.habitLogs).forEach(d => {
    state.data.habitLogs[d] = state.data.habitLogs[d].filter(id => id !== habitId);
  });
  persistData();
  showToast('Checkbox removed');
};

function renderHabitGrid(containerId, dateStr) {
  const box = document.getElementById(containerId);
  const doneIds = state.data.habitLogs[dateStr] || [];
  box.innerHTML = state.data.habits.map(h => {
    const isDone = doneIds.includes(h.id);
    return `
      <div class="checkin-item ${isDone ? 'checked' : ''}" onclick="toggleHabitForDate('${dateStr}', '${h.id}')">
        <div class="checkin-left">
          <div class="checkbox-box">${isDone ? '✓' : ''}</div>
          <span class="checkin-text">${h.title}</span>
        </div>
        <button class="btn btn-sm" style="padding:2px 6px; border:none; background:transparent; color:var(--text-muted);" onclick="deleteHabit(event, '${h.id}')">✕</button>
      </div>
    `;
  }).join('');
}

function getDateSummary(dateStr) {
  const dayTasks = state.data.tasks.filter(t => t.date === dateStr);
  const completedItems = [];
  const pendingItems = [];

  dayTasks.forEach(t => {
    if (t.subtasks && t.subtasks.length > 0) {
      t.subtasks.forEach(st => {
        const label = `${t.title}: ${st.title}`;
        if (st.completed) completedItems.push(label);
        else pendingItems.push(label);
      });
    } else {
      if (t.completed) completedItems.push(t.title);
      else pendingItems.push(t.title);
    }
  });

  const doneHabits = state.data.habitLogs[dateStr] || [];
  if (dayTasks.length > 0 || doneHabits.length > 0) {
    state.data.habits.forEach(h => {
      if (doneHabits.includes(h.id)) completedItems.push(`Daily: ${h.title}`);
      else pendingItems.push(`Daily: ${h.title}`);
    });
  }

  const total = completedItems.length + pendingItems.length;
  const pct = total === 0 ? 0 : Math.round((completedItems.length / total) * 100);
  return { date: dateStr, total, completed: completedItems, pending: pendingItems, pct };
}

function calculateCurrentStreak() {
  let streak = 0;
  const d = new Date();
  for (let i = 0; i < 365; i++) {
    const ds = d.toISOString().split('T')[0];
    const sum = getDateSummary(ds);
    if (sum.completed.length > 0) {
      streak++;
    } else if (i > 0) {
      break;
    }
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

function renderDashboard() {
  const today = todayStr();
  document.getElementById('todayLabel').textContent = new Date().toLocaleDateString('en-IN', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  });
  renderHabitGrid('dashHabitList', today);

  let allDone = 0, allPending = 0;
  state.data.tasks.forEach(t => {
    (t.subtasks || []).forEach(s => s.completed ? allDone++ : allPending++);
  });
  const todayDoneHabits = (state.data.habitLogs[today] || []).length;
  const todayPendingHabits = Math.max(0, state.data.habits.length - todayDoneHabits);
  allDone += todayDoneHabits;
  allPending += todayPendingHabits;

  const totalAll = allDone + allPending;
  const overallPct = totalAll ? Math.round((allDone / totalAll) * 100) : 0;

  document.getElementById('kpiTotal').textContent = totalAll;
  document.getElementById('kpiDone').textContent = allDone;
  document.getElementById('kpiPending').textContent = allPending;
  document.getElementById('kpiRate').textContent = overallPct + '%';
  document.getElementById('kpiStreak').textContent = calculateCurrentStreak() + ' Days';

  const todaySum = getDateSummary(today);
  document.getElementById('progTodayText').textContent = todaySum.pct + '%';
  document.getElementById('progTodayBar').style.width = todaySum.pct + '%';

  const calcRangeAvg = (days) => {
    let sum = 0, count = 0;
    for (let i = 0; i < days; i++) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const s = getDateSummary(d.toISOString().split('T')[0]);
      if (s.total > 0) { sum += s.pct; count++; }
    }
    return count ? Math.round(sum / count) : 0;
  };

  const wAvg = calcRangeAvg(7);
  const mAvg = calcRangeAvg(30);
  document.getElementById('progWeekText').textContent = wAvg + '%';
  document.getElementById('progWeekBar').style.width = wAvg + '%';
  document.getElementById('progMonthText').textContent = mAvg + '%';
  document.getElementById('progMonthBar').style.width = mAvg + '%';

  const sampleBtn = document.getElementById('loadSampleBtn');
  if (sampleBtn) sampleBtn.style.display = state.data.tasks.length === 0 ? 'inline-flex' : 'none';

  const todayTasks = state.data.tasks.filter(t => t.date === today);
  const ov = document.getElementById('dashTaskOverview');
  if (todayTasks.length === 0) {
    ov.innerHTML = `<p style="color:var(--text-muted); font-size:0.86rem;">No tasks scheduled for today. Click "+ New Task" or "Load Sample Tasks" to begin.</p>`;
    return;
  }
  ov.innerHTML = todayTasks.map(t => {
    const done = (t.subtasks || []).filter(s => s.completed).length;
    const tot = (t.subtasks || []).length;
    const pct = tot ? Math.round((done / tot) * 100) : 0;
    return `
      <div style="padding:12px; border:1px solid var(--border); border-radius:11px; margin-bottom:10px; background:var(--bg-input);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <div>
            <strong>${t.title}</strong>
            <span class="badge badge-${t.priority.toLowerCase()}" style="margin-left:8px;">${t.priority}</span>
          </div>
          <span style="font-size:0.8rem; font-weight:700; color:var(--accent)">${done}/${tot} (${pct}%)</span>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${(t.subtasks || []).map(st => `
            <button class="btn btn-sm" style="${st.completed ? 'border-color:var(--accent); background:var(--accent-soft); text-decoration:line-through;' : ''}"
              onclick="toggleSubtask('${t.id}', '${st.id}')">
              ${st.completed ? '✓' : '○'} ${st.title}
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }).join('');
}

window.renderTasksView = function() {
  const dateVal = document.getElementById('taskDateFilter').value || todayStr();
  const prioVal = document.getElementById('taskPriorityFilter').value;
  const searchVal = (document.getElementById('taskSearchInput')?.value || '').trim().toLowerCase();

  document.getElementById('habitDateBadge').textContent = dateVal;
  renderHabitGrid('tasksHabitList', dateVal);

  let list = state.data.tasks.filter(t => t.date === dateVal);
  if (prioVal !== 'ALL') list = list.filter(t => t.priority === prioVal);
  if (searchVal) {
    list = list.filter(t =>
      t.title.toLowerCase().includes(searchVal) ||
      (t.notes || '').toLowerCase().includes(searchVal) ||
      (t.subtasks || []).some(s => s.title.toLowerCase().includes(searchVal))
    );
  }

  const container = document.getElementById('mainTaskContainer');
  if (list.length === 0) {
    container.innerHTML = `<div class="card" style="text-align:center; color:var(--text-muted);">No matching tasks for ${dateVal}. Add a Main Task above!</div>`;
    return;
  }

  container.innerHTML = list.map(t => {
    const subs = t.subtasks || [];
    const done = subs.filter(s => s.completed).length;
    const pct = subs.length ? Math.round((done / subs.length) * 100) : 0;
    return `
      <div class="task-card">
        <div class="task-top">
          <div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <h3 style="font-size:1.05rem;">${t.title}</h3>
              <span class="badge badge-${t.priority.toLowerCase()}">${t.priority}</span>
              ${t.startTime ? `<span style="font-size:0.76rem; color:var(--text-muted)">🕒 ${t.startTime}${t.endTime ? ' - ' + t.endTime : ''}</span>` : ''}
            </div>
            ${t.notes ? `<p style="font-size:0.8rem; color:var(--text-muted); margin-top:4px;">${t.notes}</p>` : ''}
          </div>
          <div style="display:flex; gap:6px;">
            <button class="btn btn-sm" onclick="openTaskModal('${t.date}', '${t.id}')">✏️ Edit</button>
            <button class="btn btn-danger btn-sm" onclick="deleteMainTask('${t.id}')">🗑️</button>
          </div>
        </div>

        <div style="margin-top:10px;">
          <div style="display:flex; justify-content:space-between; font-size:0.78rem; font-weight:700;">
            <span>Progress</span><span>${done}/${subs.length} (${pct}%)</span>
          </div>
          <div class="prog-bar-bg"><div class="prog-bar-fill" style="width:${pct}%"></div></div>
        </div>

        <div class="subtask-list">
          ${subs.map(st => `
            <div class="subtask-row ${st.completed ? 'done' : ''}">
              <label style="display:flex; align-items:center; gap:10px; cursor:pointer; flex:1;">
                <input type="checkbox" style="width:17px; height:17px; accent-color:var(--accent);" ${st.completed ? 'checked' : ''} onchange="toggleSubtask('${t.id}', '${st.id}')" />
                <span style="font-size:0.88rem; font-weight:600;">${st.title}</span>
              </label>
              <button class="btn btn-sm" style="border:none; background:transparent; color:var(--text-muted);" onclick="deleteSubtask('${t.id}', '${st.id}')">✕</button>
            </div>
          `).join('')}
        </div>

        <div style="display:flex; gap:8px; margin-top:10px;">
          <input type="text" id="addSub_${t.id}" placeholder="Add subtask to ${t.title}..." style="padding:7px 10px; font-size:0.84rem;" />
          <button class="btn btn-sm btn-primary" onclick="addSubtaskInline('${t.id}')">+ Subtask</button>
        </div>
      </div>
    `;
  }).join('');
};

window.openTaskModal = function(datePreset, editId = '') {
  document.getElementById('taskModal').classList.add('open');
  document.getElementById('editTaskId').value = editId;
  if (editId) {
    const t = state.data.tasks.find(x => x.id === editId);
    document.getElementById('modalTitle').textContent = 'Edit Main Task';
    document.getElementById('taskTitleInput').value = t.title;
    document.getElementById('taskDateInput').value = t.date;
    document.getElementById('taskPriorityInput').value = t.priority;
    document.getElementById('taskStartInput').value = t.startTime || '';
    document.getElementById('taskEndInput').value = t.endTime || '';
    document.getElementById('taskSubtasksInput').value = (t.subtasks || []).map(s => s.title).join(', ');
    document.getElementById('taskNotesInput').value = t.notes || '';
  } else {
    document.getElementById('modalTitle').textContent = 'Add Main Task';
    document.getElementById('taskTitleInput').value = '';
    document.getElementById('taskDateInput').value = datePreset || document.getElementById('taskDateFilter').value || todayStr();
    document.getElementById('taskPriorityInput').value = 'Medium';
    document.getElementById('taskStartInput').value = '';
    document.getElementById('taskEndInput').value = '';
    document.getElementById('taskSubtasksInput').value = '';
    document.getElementById('taskNotesInput').value = '';
  }
};

window.closeTaskModal = function() {
  document.getElementById('taskModal').classList.remove('open');
};

window.saveTaskFromModal = function() {
  const title = document.getElementById('taskTitleInput').value.trim();
  const date = document.getElementById('taskDateInput').value;
  if (!title || !date) { showToast('Task title and date are required!'); return; }

  const editId = document.getElementById('editTaskId').value;
  const priority = document.getElementById('taskPriorityInput').value;
  const startTime = document.getElementById('taskStartInput').value;
  const endTime = document.getElementById('taskEndInput').value;
  const notes = document.getElementById('taskNotesInput').value.trim();
  const rawSubs = document.getElementById('taskSubtasksInput').value.split(',').map(s => s.trim()).filter(Boolean);

  if (editId) {
    const idx = state.data.tasks.findIndex(t => t.id === editId);
    const oldSubs = state.data.tasks[idx].subtasks || [];
    const updatedSubs = rawSubs.map((stTitle, i) => {
      const existing = oldSubs.find(o => o.title.toLowerCase() === stTitle.toLowerCase());
      return existing || { id: 'sub_' + Date.now() + '_' + i, title: stTitle, completed: false };
    });
    state.data.tasks[idx] = { ...state.data.tasks[idx], title, date, priority, startTime, endTime, notes, subtasks: updatedSubs };
    showToast('Task updated');
  } else {
    const subtasks = rawSubs.map((stTitle, i) => ({ id: 'sub_' + Date.now() + '_' + i, title: stTitle, completed: false }));
    state.data.tasks.push({ id: 'task_' + Date.now(), title, date, priority, startTime, endTime, notes, subtasks });
    showToast('Task created');
  }

  closeTaskModal();
  persistData();
};

window.toggleSubtask = function(taskId, subId) {
  const t = state.data.tasks.find(x => x.id === taskId);
  const s = t.subtasks.find(x => x.id === subId);
  s.completed = !s.completed;
  persistData();
};

window.addSubtaskInline = function(taskId) {
  const inp = document.getElementById('addSub_' + taskId);
  const val = inp.value.trim();
  if (!val) return;
  const t = state.data.tasks.find(x => x.id === taskId);
  t.subtasks.push({ id: 'sub_' + Date.now(), title: val, completed: false });
  inp.value = '';
  persistData();
  showToast('Subtask added');
};

window.deleteSubtask = function(taskId, subId) {
  const t = state.data.tasks.find(x => x.id === taskId);
  t.subtasks = t.subtasks.filter(s => s.id !== subId);
  persistData();
};

window.deleteMainTask = function(taskId) {
  if (!confirm('Delete this task and all its subtasks?')) return;
  state.data.tasks = state.data.tasks.filter(t => t.id !== taskId);
  persistData();
  showToast('Task deleted');
};

// --- ANALYTICS ---
window.setAnalyticsMode = function(mode) {
  state.analyticsMode = mode;
  ['daily', 'monthly', 'custom'].forEach(m => document.getElementById('tf-' + m).classList.toggle('active', m === mode));
  document.getElementById('customControls').style.display = mode === 'custom' ? 'flex' : 'none';
  renderAnalytics();
};

window.setCustomSubMode = function(sub) {
  state.customSubMode = sub;
  document.getElementById('cm-range').classList.toggle('active', sub === 'range');
  document.getElementById('cm-fixed').classList.toggle('active', sub === 'fixed');
  document.getElementById('rangeInputs').style.display = sub === 'range' ? 'flex' : 'none';
  document.getElementById('fixedInput').style.display = sub === 'fixed' ? 'block' : 'none';
  renderAnalytics();
};

function getDatesBetween(startStr, endStr) {
  const dates = [];
  let cur = new Date(startStr);
  const end = new Date(endStr);
  if (cur > end) return [startStr];
  while (cur <= end && dates.length < 90) {
    dates.push(cur.toISOString().split('T')[0]);
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}

window.renderAnalytics = function() {
  let dateList = [];
  const today = todayStr();

  if (state.analyticsMode === 'daily') {
    dateList = [today];
    document.getElementById('chartTitle').textContent = `Today's Performance (${today})`;
  } else if (state.analyticsMode === 'monthly') {
    const start = new Date(); start.setDate(start.getDate() - 29);
    dateList = getDatesBetween(start.toISOString().split('T')[0], today);
    document.getElementById('chartTitle').textContent = '30-Day Monthly Performance';
  } else {
    if (state.customSubMode === 'range') {
      const f = document.getElementById('customFrom').value || today;
      const t = document.getElementById('customTo').value || today;
      dateList = getDatesBetween(f, t);
      document.getElementById('chartTitle').textContent = `Custom Range (${f} to ${t})`;
    } else {
      const fix = document.getElementById('customFixed').value || today;
      dateList = [fix];
      document.getElementById('chartTitle').textContent = `Fixed Date Inspection (${fix})`;
    }
  }

  const summaries = dateList.map(d => getDateSummary(d));
  const recorded = summaries.filter(s => s.total > 0);
  const avg = recorded.length ? Math.round(recorded.reduce((a, b) => a + b.pct, 0) / recorded.length) : 0;
  const best = recorded.length ? recorded.reduce((a, b) => (b.pct > a.pct ? b : a)) : null;
  const totDone = summaries.reduce((a, b) => a + b.completed.length, 0);
  const totPend = summaries.reduce((a, b) => a + b.pending.length, 0);

  document.getElementById('anAvg').textContent = avg + '%';
  document.getElementById('anBest').textContent = best ? `${best.date.slice(5)} (${best.pct}%)` : '—';
  document.getElementById('anDays').textContent = recorded.length;
  document.getElementById('anRatio').textContent = `${totDone} / ${totPend}`;

  if (!dateList.includes(state.selectedAnalyticsDate)) {
    state.selectedAnalyticsDate = dateList[dateList.length - 1];
  }
  updateAnalyticsDetailPanel(state.selectedAnalyticsDate);

  const ctx = document.getElementById('perfChart').getContext('2d');
  if (state.chartInstance) state.chartInstance.destroy();

  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const gridColor = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';
  const textColor = isDark ? '#94A3B8' : '#475569';

  let labels = summaries.map(s => s.date.slice(5));
  let values = summaries.map(s => s.pct);

  if (dateList.length === 1) {
    const singleDate = dateList[0];
    const dayTasks = state.data.tasks.filter(t => t.date === singleDate);
    labels = ['Daily Checkboxes', ...dayTasks.map(t => t.title)];
    const doneHab = (state.data.habitLogs[singleDate] || []).length;
    const habPct = state.data.habits.length ? Math.round((doneHab / state.data.habits.length) * 100) : 0;
    values = [
      habPct,
      ...dayTasks.map(t => {
        const subs = t.subtasks || [];
        return subs.length ? Math.round((subs.filter(s => s.completed).length / subs.length) * 100) : 0;
      })
    ];
  }

  state.chartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Completion %',
        data: values,
        backgroundColor: '#10B981',
        borderRadius: 7,
        maxBarThickness: 38
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      onClick: (_, elements) => {
        if (elements.length > 0 && dateList.length > 1) {
          const idx = elements[0].index;
          state.selectedAnalyticsDate = dateList[idx];
          updateAnalyticsDetailPanel(state.selectedAnalyticsDate);
        }
      },
      scales: {
        y: { beginAtZero: true, max: 100, ticks: { color: textColor, callback: v => v + '%' }, grid: { color: gridColor } },
        x: { ticks: { color: textColor }, grid: { display: false } }
      },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: c => `Completion: ${c.parsed.y}%` } }
      }
    }
  });
};

function updateAnalyticsDetailPanel(dateStr) {
  const sum = getDateSummary(dateStr);
  document.getElementById('detailDateTitle').textContent = dateStr;
  document.getElementById('detailDateRate').textContent = sum.pct + '%';
  document.getElementById('detailCompletedList').innerHTML = sum.completed.length
    ? sum.completed.map(i => `<div>• ${i}</div>`).join('')
    : `<div style="color:var(--text-muted)">No completed items</div>`;
  document.getElementById('detailPendingList').innerHTML = sum.pending.length
    ? sum.pending.map(i => `<div>• ${i}</div>`).join('')
    : `<div style="color:var(--text-muted)">No pending items</div>`;
}

// --- CALENDAR ---
window.changeMonth = function(delta) {
  state.calMonth.setMonth(state.calMonth.getMonth() + delta);
  renderCalendar();
};

window.renderCalendar = function() {
  const year = state.calMonth.getFullYear();
  const month = state.calMonth.getMonth();
  document.getElementById('calMonthLabel').textContent = state.calMonth.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const heads = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => `<div class="cal-head">${d}</div>`).join('');

  let cells = '';
  for (let i = 0; i < firstDay; i++) cells += `<div class="cal-cell empty"></div>`;

  for (let day = 1; day <= daysInMonth; day++) {
    const dStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const sum = getDateSummary(dStr);
    const isSelected = state.selectedCalDate === dStr;
    cells += `
      <div class="cal-cell ${isSelected ? 'active' : ''}" onclick="selectCalDate('${dStr}')">
        <span class="cal-num">${day}</span>
        ${sum.total > 0 ? `<span class="cal-tag">${sum.pct}%</span>` : ''}
      </div>
    `;
  }

  document.getElementById('calGrid').innerHTML = heads + cells;
  selectCalDate(state.selectedCalDate, false);
};

window.selectCalDate = function(dStr, reRender = true) {
  state.selectedCalDate = dStr;
  if (reRender) renderCalendar();
  document.getElementById('calSelectedLabel').textContent = dStr;
  const sum = getDateSummary(dStr);
  document.getElementById('calDayDetails').innerHTML = sum.total === 0
    ? `<p style="color:var(--text-muted); font-size:0.85rem;">No tasks recorded on ${dStr}.</p>`
    : `<div style="margin-bottom:8px; font-weight:700; color:var(--accent)">Completion: ${sum.pct}%</div>
       ${sum.completed.map(c => `<div style="font-size:0.85rem; margin-bottom:4px;">✅ ${c}</div>`).join('')}
       ${sum.pending.map(p => `<div style="font-size:0.85rem; margin-bottom:4px;">⏳ ${p}</div>`).join('')}`;
};

// --- PWA APP ICON GENERATOR ---
function drawAppIcon(canvas) {
  const ctx = canvas.getContext('2d');
  const s = canvas.width;
  ctx.clearRect(0, 0, s, s);

  const r = s * 0.22;
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.roundRect(0, 0, s, s, r);
  ctx.fill();

  ctx.strokeStyle = '#10B981';
  ctx.lineWidth = s * 0.03;
  ctx.stroke();

  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(s * 0.24, s * 0.28, s * 0.52, s * 0.07);
  ctx.fillRect(s * 0.24, s * 0.46, s * 0.36, s * 0.07);

  ctx.strokeStyle = '#10B981';
  ctx.lineWidth = s * 0.08;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(s * 0.25, s * 0.68);
  ctx.lineTo(s * 0.36, s * 0.78);
  ctx.lineTo(s * 0.55, s * 0.58);
  ctx.stroke();

  ctx.fillStyle = '#3B82F6';
  ctx.fillRect(s * 0.62, s * 0.68, s * 0.06, s * 0.12);
  ctx.fillStyle = '#10B981';
  ctx.fillRect(s * 0.71, s * 0.58, s * 0.06, s * 0.22);
}

window.downloadIcon = function(size, filename) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  drawAppIcon(c);
  const link = document.createElement('a');
  link.download = filename;
  link.href = c.toDataURL('image/png');
  link.click();
};

// --- FIREBASE AUTHENTICATION & FIRESTORE ---
window.openAuthModal = function() {
  document.getElementById('authModal').classList.add('open');
};
window.closeAuthModal = function() {
  document.getElementById('authModal').classList.remove('open');
};

window.switchAuthTab = function(tab) {
  document.getElementById('authTabEmail').classList.toggle('active', tab === 'email');
  document.getElementById('authTabPhone').classList.toggle('active', tab === 'phone');
  document.getElementById('authEmailSection').style.display = tab === 'email' ? 'block' : 'none';
  document.getElementById('authPhoneSection').style.display = tab === 'phone' ? 'block' : 'none';
};

window.saveFirebaseConfig = function() {
  try {
    const raw = document.getElementById('firebaseConfigInput').value.trim();
    const cfg = JSON.parse(raw);
    localStorage.setItem('my_tracker_fb_cfg', JSON.stringify(cfg));
    initFirebase(cfg);
    showToast('Firebase connected! Now you can login.');
  } catch (e) {
    showToast('Invalid Firebase JSON config!');
  }
};

window.clearFirebaseConfig = function() {
  localStorage.removeItem('my_tracker_fb_cfg');
  document.getElementById('firebaseConfigInput').value = '';
  document.getElementById('syncText').textContent = 'Local Mode (Click to Login)';
  showToast('Firebase disconnected');
};

function initFirebase(cfg) {
  try {
    state.fbApp = initializeApp(cfg);
    state.auth = getAuth(state.fbApp);
    state.db = getFirestore(state.fbApp);

    onAuthStateChanged(state.auth, (user) => {
      state.user = user;
      if (state.unsubscribeSnapshot) {
        state.unsubscribeSnapshot();
        state.unsubscribeSnapshot = null;
      }

      if (user) {
        const label = user.email || user.phoneNumber || 'Cloud User';
        document.getElementById('syncText').textContent = 'Synced: ' + label;
        document.getElementById('userBadgeBox').style.display = 'block';
        document.getElementById('userDisplayEmail').textContent = label;
        document.getElementById('openAuthSidebarBtn').style.display = 'none';
        document.getElementById('logoutSidebarBtn').style.display = 'block';

        const localUserSaved = localStorage.getItem(`${STORAGE_KEY}_${user.uid}`);
        state.data = localUserSaved ? JSON.parse(localUserSaved) : emptyInitialData();
        refreshAllViews();

        state.unsubscribeSnapshot = onSnapshot(doc(state.db, 'users', user.uid), (snap) => {
          if (snap.exists() && snap.data().trackerData) {
            state.data = snap.data().trackerData;
            localStorage.setItem(`${STORAGE_KEY}_${user.uid}`, JSON.stringify(state.data));
            refreshAllViews();
          } else {
            persistData();
          }
        });
      } else {
        document.getElementById('syncText').textContent = 'Local Mode (Click to Login)';
        document.getElementById('userBadgeBox').style.display = 'none';
        document.getElementById('openAuthSidebarBtn').style.display = 'block';
        document.getElementById('logoutSidebarBtn').style.display = 'none';
        state.data = loadInitialData();
        refreshAllViews();
      }
    });
  } catch (e) {
    console.error('Firebase init error:', e);
    showToast('Firebase init error: ' + e.message);
  }
}

window.loginWithEmail = async function() {
  if (!state.auth) { showToast('Please paste Firebase Config in Settings first!'); return; }
  const email = document.getElementById('authEmailInput').value.trim();
  const pass = document.getElementById('authPassInput').value;
  if (!email || !pass) { showToast('Enter email and password!'); return; }
  try {
    await signInWithEmailAndPassword(state.auth, email, pass);
    closeAuthModal();
    showToast('Logged in successfully!');
  } catch (e) {
    showToast('Login failed: ' + e.message);
  }
};

window.signupWithEmail = async function() {
  if (!state.auth) { showToast('Please paste Firebase Config in Settings first!'); return; }
  const email = document.getElementById('authEmailInput').value.trim();
  const pass = document.getElementById('authPassInput').value;
  if (!email || pass.length < 6) { showToast('Enter valid email & 6+ char password!'); return; }
  try {
    await createUserWithEmailAndPassword(state.auth, email, pass);
    closeAuthModal();
    showToast('Account created & logged in!');
  } catch (e) {
    showToast('Sign-up failed: ' + e.message);
  }
};

window.sendFirebasePhoneOTP = async function() {
  if (!state.auth) { showToast('Please paste Firebase Config in Settings first!'); return; }
  const phone = document.getElementById('authPhoneInput').value.trim();
  if (!phone.startsWith('+')) { showToast('Include country code, e.g. +919876543210'); return; }
  try {
    if (!window.recaptchaVerifier) {
      window.recaptchaVerifier = new RecaptchaVerifier(state.auth, 'recaptcha-container', { size: 'normal' });
    }
    state.confirmationResult = await signInWithPhoneNumber(state.auth, phone, window.recaptchaVerifier);
    document.getElementById('otpVerifyBox').style.display = 'block';
    showToast('SMS OTP sent to ' + phone);
  } catch (e) {
    showToast('OTP Error: ' + e.message);
  }
};

window.verifyFirebasePhoneOTP = async function() {
  const code = document.getElementById('authOtpCodeInput').value.trim();
  if (!state.confirmationResult || !code) { showToast('Enter the 6-digit OTP!'); return; }
  try {
    await state.confirmationResult.confirm(code);
    closeAuthModal();
    showToast('Mobile verified & logged in!');
  } catch (e) {
    showToast('Invalid OTP: ' + e.message);
  }
};

window.logoutFirebaseUser = async function() {
  if (!state.auth) return;
  await signOut(state.auth);
  showToast('Logged out safely');
};

// --- PWA & INIT ---
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  state.deferredPrompt = e;
  document.getElementById('installPwaBtn').style.display = 'inline-flex';
});
window.installPWA = async function() {
  if (!state.deferredPrompt) return;
  state.deferredPrompt.prompt();
  await state.deferredPrompt.userChoice;
  state.deferredPrompt = null;
  document.getElementById('installPwaBtn').style.display = 'none';
};

function refreshAllViews() {
  renderDashboard();
  renderTasksView();
  if (document.getElementById('view-analytics').classList.contains('active')) renderAnalytics();
  if (document.getElementById('view-calendar').classList.contains('active')) renderCalendar();
}

document.getElementById('taskDateFilter').value = todayStr();
document.getElementById('customFrom').value = todayStr();
document.getElementById('customTo').value = todayStr();
document.getElementById('customFixed').value = todayStr();
drawAppIcon(document.getElementById('iconPreviewCanvas'));

const savedFb = localStorage.getItem('my_tracker_fb_cfg');
if (savedFb) {
  document.getElementById('firebaseConfigInput').value = savedFb;
  initFirebase(JSON.parse(savedFb));
}

refreshAllViews();
