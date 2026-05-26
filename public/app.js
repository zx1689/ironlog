// ============================
//  IRONLOG v2 — API-driven SPA
// ============================

let currentUser = null;   // { id, name, color, isAdmin }
let token = null;
let currentTab = 'dashboard';
let editingWorkoutId = null;
let editingMealId = null;
let pendingLoginUser = null;

// Tips & Recipes cache
let tips = [];
let recipes = [];
let currentTipCat = 'all', tipSearchQuery = '';
let currentRecipeCat = 'all', recipeSearchQuery = '';

// Data cache
let workouts = [], meals = [], profile = null, prs = [];

// ============================
//  NETWORK STATUS
// ============================
let isOnline = navigator.onLine;

window.addEventListener('online', () => {
  isOnline = true;
  document.getElementById('offline-banner').style.display = 'none';
  document.getElementById('offline-banner').textContent = '网络连接已断开 — 部分功能不可用';
  showToast('网络已恢复');
  // Refresh current view
  if (currentUser && !currentUser.isAdmin) {
    if (currentTab === 'dashboard') refreshDashboard();
    else if (currentTab === 'training') refreshWorkoutList();
    else if (currentTab === 'diet') refreshMealList();
    else if (currentTab === 'tips') refreshTips();
    else if (currentTab === 'recipes') refreshRecipes();
    else if (currentTab === 'profile') { loadProfileForm(); refreshPRList(); }
  }
});

window.addEventListener('offline', () => {
  isOnline = false;
  document.getElementById('offline-banner').style.display = 'block';
  document.getElementById('offline-banner').textContent = '网络连接已断开 — 部分功能不可用';
});

// ============================
//  LOCAL CACHE (offline fallback)
// ============================
function cacheSet(key, data) {
  try { localStorage.setItem('ironlog_cache_' + key, JSON.stringify(data)); } catch(e) {}
}
function cacheGet(key) {
  try { const d = localStorage.getItem('ironlog_cache_' + key); return d ? JSON.parse(d) : null; } catch(e) { return null; }
}

// ============================
//  API HELPERS
// ============================
const API = '/api';

async function api(method, path, body) {
  if (!isOnline) throw new Error('网络已断开，请检查连接后重试');

  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (token) opts.headers['Authorization'] = 'Bearer ' + token;
  if (body) opts.body = JSON.stringify(body);

  let res, data;
  try {
    res = await fetch(API + path, opts);
    data = await res.json();
  } catch (e) {
    if (e.message === 'Failed to fetch' || e.name === 'TypeError') {
      throw new Error('无法连接服务器，请检查网络');
    }
    throw e;
  }

  if (!res.ok) {
    if (res.status === 401) {
      token = null;
      currentUser = null;
      showLoginScreen('登录已过期，请重新登录');
      throw new Error('登录已过期');
    }
    throw new Error(data.error || '请求失败');
  }
  return data;
}

// ============================
//  UI HELPERS
// ============================
function showToast(msg) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2500);
}

function todayStr() { return new Date().toISOString().split('T')[0]; }
function formatDate(d) {
  if (!d || d === '—') return '—';
  const dt = new Date(d);
  return `${dt.getMonth()+1}月${dt.getDate()}日`;
}
function getWeekStart() {
  const now = new Date();
  const day = now.getDay() || 7;
  const monday = new Date(now);
  monday.setDate(now.getDate() - day + 1);
  return monday.toISOString().split('T')[0];
}

// ============================
//  REMEMBERED USERS (per-device)
// ============================
const REMEMBERED_KEY = 'ironlog_remembered';

function getRemembered() {
  try { return JSON.parse(localStorage.getItem(REMEMBERED_KEY) || '[]'); } catch(e) { return []; }
}
function saveRemembered(list) {
  localStorage.setItem(REMEMBERED_KEY, JSON.stringify(list));
}
function rememberUser(user) {
  let list = getRemembered();
  list = list.filter(u => u.id !== user.id);
  list.unshift({ id: user.id, name: user.name, color: user.color });
  if (list.length > 8) list = list.slice(0, 8);
  saveRemembered(list);
}
function forgetUser(id) {
  saveRemembered(getRemembered().filter(u => u.id !== id));
}

function renderRemembered() {
  const remembered = getRemembered();
  const container = document.getElementById('remembered-list');
  const wrapper = document.getElementById('remembered-users');
  if (!remembered.length) { wrapper.style.display = 'none'; return; }
  wrapper.style.display = '';
  container.innerHTML = remembered.map(u => `
    <div class="user-list-item" data-id="${u.id}">
      <div class="avatar-circle" style="background:${u.color}">${u.name[0].toUpperCase()}</div>
      <div class="user-meta"><strong>${u.name}</strong><span>点击填充用户名</span></div>
    </div>
  `).join('');
  container.querySelectorAll('.user-list-item').forEach(item => {
    item.addEventListener('click', () => {
      document.getElementById('login-username').value = item.dataset.id === remembered[0]?.id ?
        getRemembered().find(u => u.id === item.dataset.id)?.name || '' : '';
      // Find the name from remembered list
      const found = getRemembered().find(u => u.id === item.dataset.id);
      if (found) {
        document.getElementById('login-username').value = found.name;
        document.getElementById('login-password').focus();
      }
    });
  });
}

// ============================
//  AUTH
// ============================
let loginMessage = '';

function showLoginScreen(msg) {
  document.getElementById('login-screen').style.display = 'flex';
  document.getElementById('app-container').style.display = 'none';
  currentUser = null;
  token = null;

  // Show login message
  const msgEl = document.getElementById('login-message');
  if (msgEl) {
    if (msg || loginMessage) {
      msgEl.textContent = msg || loginMessage;
      msgEl.style.display = 'block';
      if (msg) { loginMessage = msg; setTimeout(() => { loginMessage = ''; }, 5000); }
    } else {
      msgEl.style.display = 'none';
    }
  }

  resetToMainLogin();
  renderRemembered();
}

function resetToMainLogin() {
  document.getElementById('login-main').classList.remove('hidden');
  document.getElementById('login-register').classList.add('hidden');
  document.getElementById('login-admin').classList.add('hidden');
  document.getElementById('login-error').style.display = 'none';
  document.getElementById('login-password').value = '';
  if (!document.getElementById('login-username').value) {
    document.getElementById('login-username').focus();
  }
}

function showApp() {
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('app-container').style.display = 'flex';

  const isAdmin = currentUser && currentUser.isAdmin;

  document.querySelectorAll('.sidebar-nav .nav-item').forEach(el => {
    if (isAdmin) el.style.display = el.dataset.tab === 'admin' ? '' : 'none';
    else el.style.display = el.dataset.tab === 'admin' ? 'none' : '';
  });
  document.querySelectorAll('#mobile-nav .mob-nav-item').forEach(el => {
    el.style.display = isAdmin ? 'none' : '';
  });

  document.getElementById('sidebar-username').textContent = isAdmin ? '管理员' : currentUser.name;
  document.getElementById('user-avatar').textContent = isAdmin ? 'A' : currentUser.name[0].toUpperCase();
  document.getElementById('user-avatar').style.background = isAdmin ? '#a04040' : currentUser.color;

  const userInfoEl = document.querySelector('.sidebar-user .user-info');
  userInfoEl.style.cursor = isAdmin ? 'default' : 'pointer';
  userInfoEl.onclick = isAdmin ? null : () => showLoginScreen();

  // Remember this user on this device
  if (!isAdmin && currentUser) rememberUser(currentUser);

  if (isAdmin) {
    document.getElementById('greeting-user').textContent = '管理员';
    switchTab('admin');
    refreshAdminPanel();
  } else {
    document.getElementById('greeting-user').textContent = currentUser.name;
    switchTab('dashboard');
  }
}

// ====== Login ======
document.getElementById('btn-login').addEventListener('click', async () => {
  const name = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;
  const errEl = document.getElementById('login-error');
  if (!name) { errEl.textContent = '请输入用户名'; errEl.style.display = 'block'; return; }
  if (!password) { errEl.textContent = '请输入密码'; errEl.style.display = 'block'; return; }
  try {
    const data = await api('POST', '/login', { name, password });
    token = data.token;
    currentUser = data.user;
    document.getElementById('login-username').value = '';
    document.getElementById('login-password').value = '';
    showApp();
  } catch (e) {
    errEl.textContent = e.message;
    errEl.style.display = 'block';
  }
});

// ====== Register ======
document.getElementById('btn-goto-register').addEventListener('click', () => {
  document.getElementById('login-main').classList.add('hidden');
  document.getElementById('login-register').classList.remove('hidden');
  document.getElementById('reg-username').value = '';
  document.getElementById('reg-password').value = '';
  document.getElementById('reg-username').focus();
});

document.getElementById('btn-reg-back').addEventListener('click', () => resetToMainLogin());

document.getElementById('btn-register').addEventListener('click', async () => {
  const name = document.getElementById('reg-username').value.trim();
  const password = document.getElementById('reg-password').value;
  if (!name) { showToast('请输入用户名'); return; }
  if (!password || password.length < 2) { showToast('密码至少2位'); return; }
  try {
    const data = await api('POST', '/register', { name, password });
    token = data.token;
    currentUser = data.user;
    document.getElementById('reg-username').value = '';
    document.getElementById('reg-password').value = '';
    showApp();
  } catch (e) { showToast(e.message); }
});

// ====== Admin ======
document.getElementById('btn-goto-admin').addEventListener('click', () => {
  document.getElementById('login-main').classList.add('hidden');
  document.getElementById('login-admin').classList.remove('hidden');
  document.getElementById('admin-password').value = '';
  document.getElementById('admin-msg').style.display = 'none';
  document.getElementById('admin-password').focus();
});

document.getElementById('btn-admin-back').addEventListener('click', () => resetToMainLogin());

document.getElementById('btn-admin-login').addEventListener('click', async () => {
  const pw = document.getElementById('admin-password').value;
  try {
    const data = await api('POST', '/admin/login', { password: pw });
    token = data.token;
    currentUser = data.user;
    showApp();
  } catch (e) {
    document.getElementById('admin-msg').textContent = e.message;
    document.getElementById('admin-msg').style.display = 'block';
  }
});

// Logout
document.getElementById('btn-logout').addEventListener('click', () => {
  if (currentUser && currentUser.isAdmin) {
    showLoginScreen();
  } else {
    if (confirm('确定要退出吗？')) showLoginScreen();
  }
});

// Exit admin
document.getElementById('btn-exit-admin').addEventListener('click', () => showLoginScreen());

// Sidebar toggle
document.querySelector('.sidebar-toggle').addEventListener('click', () => {
  document.getElementById('sidebar').classList.toggle('collapsed');
});

// ============================
//  TAB SWITCHING
// ============================
function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  const section = document.getElementById('tab-' + tab);
  if (section) section.classList.add('active');
  document.querySelectorAll('.nav-item, .mob-nav-item').forEach(el => {
    el.classList.toggle('active', el.dataset.tab === tab);
  });

  if (tab === 'dashboard') refreshDashboard();
  if (tab === 'training') refreshWorkoutList();
  if (tab === 'diet') { loadFoodDB(); refreshMealList(); }
  if (tab === 'tips') refreshTips();
  if (tab === 'recipes') refreshRecipes();
  if (tab === 'profile') { loadProfileForm(); refreshPRList(); }
  if (tab === 'admin') refreshAdminPanel();
}

document.querySelectorAll('.nav-item, .mob-nav-item').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});
document.querySelector('.logo').addEventListener('click', (e) => {
  e.preventDefault();
  if (currentUser && currentUser.isAdmin) switchTab('admin');
  else switchTab('dashboard');
});

// ============================
//  FOOD DB
// ============================
let foodDB = [];

async function loadFoodDB() {
  if (foodDB.length) return;
  try {
    foodDB = await api('GET', '/food-db');
    cacheSet('fooddb', foodDB);
  } catch (e) {
    // Fallback to cache
    const cached = cacheGet('fooddb');
    if (cached) foodDB = cached;
  }
  const datalist = document.getElementById('food-datalist');
  if (datalist && foodDB.length) {
    datalist.innerHTML = foodDB.map(f => `<option value="${f.name}">`).join('');
  }
}

function findFood(name) {
  const exact = foodDB.find(f => f.name === name);
  if (exact) return exact;
  const lower = name.toLowerCase();
  return foodDB.find(f => f.name.includes(name) || name.includes(f.name) || f.name.toLowerCase().includes(lower));
}

function calcMacros(foodName, grams) {
  const food = findFood(foodName);
  if (!food) return null;
  const ratio = grams / 100;
  return {
    name: food.name, amount: grams,
    kcal: Math.round(food.kcal * ratio),
    protein: +(food.protein * ratio).toFixed(1),
    carbs: +(food.carbs * ratio).toFixed(1),
    fat: +(food.fat * ratio).toFixed(1),
  };
}

// ============================
//  DASHBOARD
// ============================
async function refreshDashboard() {
  try {
    workouts = await api('GET', '/workouts');
    meals = await api('GET', '/meals');
  } catch (e) { workouts = []; meals = []; }

  document.querySelector('.today-date').textContent = new Date().toLocaleDateString('zh-CN', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  });

  const weekStart = getWeekStart();
  document.getElementById('stat-workouts').textContent = workouts.filter(w => w.date >= weekStart).length;
  document.getElementById('stat-exercises').textContent = workouts.reduce((s, w) => s + w.exercises.length, 0);
  document.getElementById('stat-meals').textContent = meals.filter(m => m.date === todayStr()).length;
  document.getElementById('stat-streak').textContent = calcStreak();

  // Recent workouts
  const recentW = [...workouts].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  const rw = document.getElementById('recent-workouts');
  if (recentW.length === 0) rw.innerHTML = '<p class="empty-msg">暂无记录</p>';
  else rw.innerHTML = recentW.map(w => `
    <div class="recent-item"><div class="ri-title">${w.muscle}训练 · ${w.exercises.length}个动作</div><div class="ri-meta">${formatDate(w.date)}</div></div>
  `).join('');

  // Recent meals
  const recentM = [...meals].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  const rm = document.getElementById('recent-meals');
  if (recentM.length === 0) rm.innerHTML = '<p class="empty-msg">暂无记录</p>';
  else rm.innerHTML = recentM.map(m => {
    const tc = m.foods.reduce((s, f) => s + f.kcal, 0);
    const tp = m.foods.reduce((s, f) => s + f.protein, 0);
    return `<div class="recent-item"><div class="ri-title">${m.type} · ${tc}kcal · 蛋白${tp.toFixed(1)}g</div><div class="ri-meta">${formatDate(m.date)}</div></div>`;
  }).join('');

  renderCalorieChart();
}

function calcStreak() {
  if (!workouts.length) return 0;
  const dates = [...new Set(workouts.map(w => w.date))].sort().reverse();
  let streak = 0;
  const today = new Date();
  for (let i = 0; i < dates.length; i++) {
    const expected = new Date(today);
    expected.setDate(today.getDate() - i);
    if (dates[i] === expected.toISOString().split('T')[0]) streak++;
    else {
      if (i === 0) {
        const yesterday = new Date(today);
        yesterday.setDate(today.getDate() - 1);
        if (dates[0] === yesterday.toISOString().split('T')[0]) streak = 1;
      }
      break;
    }
  }
  return streak;
}

function renderCalorieChart() {
  const container = document.getElementById('calorie-chart');
  if (!container) return;
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const ds = d.toISOString().split('T')[0];
    const tc = meals.filter(m => m.date === ds).reduce((s, m) => s + m.foods.reduce((ss, f) => ss + f.kcal, 0), 0);
    days.push({ label: ['日','一','二','三','四','五','六'][d.getDay()], totalCal: tc });
  }
  const maxCal = Math.max(...days.map(d => d.totalCal), 1);
  if (days.every(d => d.totalCal === 0)) { container.innerHTML = '<p class="empty-msg">记录饮食后此处将显示趋势</p>'; return; }
  container.innerHTML = days.map(d => {
    const h = Math.max((d.totalCal / maxCal) * 100, 4);
    return `<div style="flex:1;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;min-height:100px;">
      <span style="font-size:0.65rem;color:var(--text-dim);margin-bottom:4px;">${d.totalCal||''}</span>
      <div class="chart-bar" style="height:${h}px;"></div><span class="chart-label">${d.label}</span></div>`;
  }).join('');
}

// ============================
//  WORKOUTS
// ============================
async function refreshWorkoutList() {
  try { workouts = await api('GET', '/workouts'); } catch (e) { workouts = []; }
  const filter = document.getElementById('filter-muscle').value;
  let filtered = [...workouts].sort((a, b) => b.date.localeCompare(a.date));
  if (filter !== 'all') filtered = filtered.filter(w => w.muscle === filter);
  const container = document.getElementById('workout-list');
  if (!filtered.length) { container.innerHTML = '<p class="empty-msg">暂无训练记录</p>'; return; }
  container.innerHTML = filtered.map(w => `
    <div class="log-entry"><div class="log-entry-header"><h4>${w.muscle}训练</h4><span class="log-entry-tag">${w.muscle}</span></div>
      <div class="log-entry-date">${formatDate(w.date)}</div>
      <div class="log-entry-detail">${w.exercises.map(ex => `<div class="detail-item"><strong>${ex.name}</strong> ${ex.sets}组×${ex.reps}次 ${ex.weight?ex.weight+'kg':'自重'}</div>`).join('')}</div>
      <div class="log-entry-actions">
        <button class="btn btn-ghost btn-sm edit-workout" data-id="${w.id}">编辑</button>
        <button class="btn btn-ghost btn-sm del-workout" data-id="${w.id}">删除</button>
      </div></div>
  `).join('');
  container.querySelectorAll('.edit-workout').forEach(b => b.addEventListener('click', () => editWorkout(parseInt(b.dataset.id))));
  container.querySelectorAll('.del-workout').forEach(b => b.addEventListener('click', () => deleteWorkout(parseInt(b.dataset.id))));
}

function resetWorkoutForm() {
  document.getElementById('w-date').value = todayStr();
  document.getElementById('w-muscle').value = '胸';
  document.getElementById('exercises-container').innerHTML = `
    <div class="exercise-row"><input type="text" placeholder="动作名称" class="ex-name">
    <input type="number" placeholder="组数" class="ex-sets" min="1">
    <input type="number" placeholder="次数" class="ex-reps" min="1">
    <input type="number" placeholder="重量(kg)" class="ex-weight" min="0" step="0.5">
    <button class="btn-icon remove-ex" title="删除">&times;</button></div>`;
  bindRemoveExButtons();
  editingWorkoutId = null;
  document.getElementById('workout-form').querySelector('h3').textContent = '记录训练';
}

document.getElementById('btn-add-workout').addEventListener('click', () => { resetWorkoutForm(); document.getElementById('workout-form').classList.remove('hidden'); });
document.getElementById('btn-cancel-workout').addEventListener('click', () => { document.getElementById('workout-form').classList.add('hidden'); editingWorkoutId = null; });
document.getElementById('btn-add-exercise').addEventListener('click', () => {
  const c = document.getElementById('exercises-container');
  const row = document.createElement('div'); row.className = 'exercise-row';
  row.innerHTML = `<input type="text" placeholder="动作名称" class="ex-name"><input type="number" placeholder="组数" class="ex-sets" min="1"><input type="number" placeholder="次数" class="ex-reps" min="1"><input type="number" placeholder="重量(kg)" class="ex-weight" min="0" step="0.5"><button class="btn-icon remove-ex">&times;</button>`;
  c.appendChild(row); bindRemoveExButtons();
});

function bindRemoveExButtons() {
  document.querySelectorAll('.remove-ex').forEach(b => { b.onclick = () => { const c = document.getElementById('exercises-container'); if (c.children.length > 1) b.closest('.exercise-row').remove(); }; });
}

document.getElementById('btn-save-workout').addEventListener('click', async () => {
  const date = document.getElementById('w-date').value || todayStr();
  const muscle = document.getElementById('w-muscle').value;
  const exercises = [];
  document.querySelectorAll('#exercises-container .exercise-row').forEach(row => {
    const name = row.querySelector('.ex-name').value.trim();
    const sets = parseInt(row.querySelector('.ex-sets').value) || 0;
    const reps = parseInt(row.querySelector('.ex-reps').value) || 0;
    const weight = parseFloat(row.querySelector('.ex-weight').value) || 0;
    if (name && sets && reps) exercises.push({ name, sets, reps, weight });
  });
  if (!exercises.length) { showToast('请完整填写动作'); return; }
  try {
    if (editingWorkoutId) {
      await api('PUT', '/workouts/' + editingWorkoutId, { date, muscle, exercises });
      showToast('训练已更新');
    } else {
      await api('POST', '/workouts', { date, muscle, exercises });
      showToast('训练已保存');
    }
    editingWorkoutId = null;
    document.getElementById('workout-form').classList.add('hidden');
    refreshWorkoutList();
  } catch (e) { showToast(e.message); }
});

document.getElementById('filter-muscle').addEventListener('change', refreshWorkoutList);

function editWorkout(id) {
  const w = workouts.find(w => w.id === id);
  if (!w) return;
  editingWorkoutId = id;
  document.getElementById('w-date').value = w.date;
  document.getElementById('w-muscle').value = w.muscle;
  document.getElementById('exercises-container').innerHTML = w.exercises.map(ex => `
    <div class="exercise-row"><input type="text" placeholder="动作名称" class="ex-name" value="${ex.name}">
    <input type="number" placeholder="组数" class="ex-sets" min="1" value="${ex.sets}">
    <input type="number" placeholder="次数" class="ex-reps" min="1" value="${ex.reps}">
    <input type="number" placeholder="重量(kg)" class="ex-weight" min="0" step="0.5" value="${ex.weight||''}">
    <button class="btn-icon remove-ex">&times;</button></div>`).join('');
  bindRemoveExButtons();
  document.getElementById('workout-form').querySelector('h3').textContent = '编辑训练';
  document.getElementById('workout-form').classList.remove('hidden');
  window.scrollTo({ top: document.getElementById('workout-form').offsetTop - 20, behavior: 'smooth' });
}

async function deleteWorkout(id) {
  if (!confirm('确定删除这条训练记录吗？')) return;
  try { await api('DELETE', '/workouts/' + id); refreshWorkoutList(); showToast('已删除'); } catch (e) { showToast(e.message); }
}

// ============================
//  MEALS
// ============================
async function refreshMealList() {
  try { meals = await api('GET', '/meals'); } catch (e) { meals = []; }
  const filtered = [...meals].sort((a, b) => b.date.localeCompare(a.date));
  const container = document.getElementById('meal-list');
  if (!filtered.length) { container.innerHTML = '<p class="empty-msg">暂无饮食记录</p>'; return; }
  container.innerHTML = filtered.map(m => {
    const tk = m.foods.reduce((s,f)=>s+f.kcal,0), tp = m.foods.reduce((s,f)=>s+f.protein,0);
    const tc = m.foods.reduce((s,f)=>s+f.carbs,0), tf = m.foods.reduce((s,f)=>s+f.fat,0);
    return `<div class="log-entry"><div class="log-entry-header"><h4>${m.type}</h4><span class="log-entry-tag">${tk}kcal</span></div>
      <div class="log-entry-date">${formatDate(m.date)}</div>
      <div class="log-entry-detail">${m.foods.map(f => `<div class="detail-item"><strong>${f.name} ${f.amount}g</strong><span style="font-size:0.78rem;color:var(--text-dim);display:block;margin-top:2px;">${f.unknown?'⚠ 未识别':`热量${f.kcal}kcal · 蛋白${f.protein}g · 碳水${f.carbs}g · 脂肪${f.fat}g`}</span></div>`).join('')}</div>
      <div style="margin-top:8px;font-size:0.78rem;color:var(--text-dim);">🔥 ${tk}kcal · 🥩蛋白${tp.toFixed(1)}g · 🍚碳水${tc.toFixed(1)}g · 🧈脂肪${tf.toFixed(1)}g</div>
      <div class="log-entry-actions"><button class="btn btn-ghost btn-sm edit-meal" data-id="${m.id}">编辑</button><button class="btn btn-ghost btn-sm del-meal" data-id="${m.id}">删除</button></div></div>`;
  }).join('');
  container.querySelectorAll('.edit-meal').forEach(b => b.addEventListener('click', () => editMeal(parseInt(b.dataset.id))));
  container.querySelectorAll('.del-meal').forEach(b => b.addEventListener('click', () => deleteMeal(parseInt(b.dataset.id))));
}

function resetMealForm() {
  document.getElementById('m-date').value = todayStr();
  document.getElementById('m-type').value = '早餐';
  document.getElementById('foods-container').innerHTML = `
    <div class="food-row"><input type="text" placeholder="搜索食物名称..." class="food-name" list="food-datalist" autocomplete="off">
    <input type="number" placeholder="重量(g)" class="food-amount" min="1" value="100">
    <button class="btn-icon remove-food">&times;</button>
    <div class="food-macros"><span class="macro-item">热量<strong class="calc-kcal">—</strong></span><span class="macro-item">蛋白<strong class="calc-protein">—</strong></span><span class="macro-item">碳水<strong class="calc-carbs">—</strong></span><span class="macro-item">脂肪<strong class="calc-fat">—</strong></span></div></div>`;
  bindFoodRowEvents();
  editingMealId = null;
  document.getElementById('meal-form').querySelector('h3').textContent = '记录餐食';
}

document.getElementById('btn-add-meal').addEventListener('click', () => { loadFoodDB(); resetMealForm(); document.getElementById('meal-form').classList.remove('hidden'); });
document.getElementById('btn-cancel-meal').addEventListener('click', () => { document.getElementById('meal-form').classList.add('hidden'); editingMealId = null; });
document.getElementById('btn-add-food').addEventListener('click', () => {
  const c = document.getElementById('foods-container');
  const row = document.createElement('div'); row.className = 'food-row';
  row.innerHTML = `<input type="text" placeholder="搜索食物名称..." class="food-name" list="food-datalist" autocomplete="off"><input type="number" placeholder="重量(g)" class="food-amount" min="1" value="100"><button class="btn-icon remove-food">&times;</button><div class="food-macros"><span class="macro-item">热量<strong class="calc-kcal">—</strong></span><span class="macro-item">蛋白<strong class="calc-protein">—</strong></span><span class="macro-item">碳水<strong class="calc-carbs">—</strong></span><span class="macro-item">脂肪<strong class="calc-fat">—</strong></span></div>`;
  c.appendChild(row); bindFoodRowEvents();
});

function bindFoodRowEvents() {
  document.querySelectorAll('.remove-food').forEach(b => { b.onclick = () => { const c = document.getElementById('foods-container'); if (c.children.length > 1) b.closest('.food-row').remove(); }; });
  document.querySelectorAll('#foods-container .food-row').forEach(row => {
    const ni = row.querySelector('.food-name'), ai = row.querySelector('.food-amount');
    const fn = () => updateFoodRowMacros(row);
    ni.removeEventListener('input', fn); ai.removeEventListener('input', fn);
    ni.addEventListener('input', fn); ai.addEventListener('input', fn);
  });
}

function updateFoodRowMacros(row) {
  const name = row.querySelector('.food-name').value.trim();
  const amount = parseInt(row.querySelector('.food-amount').value) || 0;
  const els = ['calc-kcal','calc-protein','calc-carbs','calc-fat'].map(c => row.querySelector('.'+c));
  if (!name || !amount) { els.forEach(e => e.textContent = '—'); return; }
  const m = calcMacros(name, amount);
  if (m) { els[0].textContent = m.kcal; els[1].textContent = m.protein+'g'; els[2].textContent = m.carbs+'g'; els[3].textContent = m.fat+'g'; }
  else { els.forEach(e => e.textContent = '?'); }
}

document.getElementById('btn-save-meal').addEventListener('click', async () => {
  const date = document.getElementById('m-date').value || todayStr();
  const type = document.getElementById('m-type').value;
  const foods = [];
  document.querySelectorAll('#foods-container .food-row').forEach(row => {
    const name = row.querySelector('.food-name').value.trim();
    const amount = parseInt(row.querySelector('.food-amount').value) || 0;
    if (!name || !amount) return;
    const m = calcMacros(name, amount);
    if (m) foods.push(m); else foods.push({ name, amount, kcal:0, protein:0, carbs:0, fat:0, unknown:true });
  });
  if (!foods.length) { showToast('请至少输入一个食物'); return; }
  try {
    if (editingMealId) {
      await api('PUT', '/meals/' + editingMealId, { date, type, foods });
      showToast('饮食已更新');
    } else {
      await api('POST', '/meals', { date, type, foods });
      showToast('饮食已保存');
    }
    editingMealId = null;
    document.getElementById('meal-form').classList.add('hidden');
    refreshMealList();
  } catch (e) { showToast(e.message); }
});

function editMeal(id) {
  const m = meals.find(m => m.id === id);
  if (!m) return;
  editingMealId = id;
  document.getElementById('m-date').value = m.date;
  document.getElementById('m-type').value = m.type;
  loadFoodDB();
  document.getElementById('foods-container').innerHTML = m.foods.map(f => {
    const k = f.kcal||0, p = f.protein||0, c = f.carbs||0, ft = f.fat||0;
    return `<div class="food-row"><input type="text" placeholder="搜索食物名称..." class="food-name" list="food-datalist" autocomplete="off" value="${f.name}"><input type="number" placeholder="重量(g)" class="food-amount" min="1" value="${f.amount}"><button class="btn-icon remove-food">&times;</button><div class="food-macros"><span class="macro-item">热量<strong class="calc-kcal">${k||'—'}</strong></span><span class="macro-item">蛋白<strong class="calc-protein">${p?p+'g':'—'}</strong></span><span class="macro-item">碳水<strong class="calc-carbs">${c?c+'g':'—'}</strong></span><span class="macro-item">脂肪<strong class="calc-fat">${ft?ft+'g':'—'}</strong></span></div></div>`;
  }).join('');
  bindFoodRowEvents();
  document.getElementById('meal-form').querySelector('h3').textContent = '编辑餐食';
  document.getElementById('meal-form').classList.remove('hidden');
  window.scrollTo({ top: document.getElementById('meal-form').offsetTop - 20, behavior: 'smooth' });
}

async function deleteMeal(id) {
  if (!confirm('确定删除吗？')) return;
  try { await api('DELETE', '/meals/' + id); refreshMealList(); showToast('已删除'); } catch (e) { showToast(e.message); }
}

// ============================
//  TIPS
// ============================
async function refreshTips() {
  try {
    tips = await api('GET', '/tips');
    cacheSet('tips', tips);
  } catch (e) {
    // Fallback to cache
    const cached = cacheGet('tips');
    if (cached) tips = cached;
    if (!isOnline) document.getElementById('offline-banner').style.display = 'block';
  }
  renderTipsList();
}

function renderTipsList() {
  const grid = document.getElementById('tips-grid');
  if (!grid) return;
  let filtered = currentTipCat === 'all' ? tips : tips.filter(t => t.cat === currentTipCat);
  if (tipSearchQuery.trim()) {
    const q = tipSearchQuery.trim().toLowerCase();
    filtered = filtered.filter(t => t.title.toLowerCase().includes(q) || t.body.toLowerCase().includes(q) || t.cat.toLowerCase().includes(q));
  }
  if (!filtered.length) { grid.innerHTML = '<p class="empty-msg" style="padding:40px;">没有匹配的技巧</p>'; return; }
  grid.innerHTML = filtered.map(t => `<div class="tip-card"><div class="tip-card-cat">${t.cat}部</div><h3>${t.title}</h3><p>${t.body}</p><div class="tip-meta"><span>${t.readTime}</span><span>${t.level}</span></div></div>`).join('');
}

document.querySelectorAll('[data-tip-cat]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-tip-cat]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentTipCat = btn.dataset.tipCat;
    renderTipsList();
  });
});
document.getElementById('tips-search').addEventListener('input', e => { tipSearchQuery = e.target.value; renderTipsList(); });

// ============================
//  RECIPES
// ============================
async function refreshRecipes() {
  try {
    recipes = await api('GET', '/recipes');
    cacheSet('recipes', recipes);
  } catch (e) {
    const cached = cacheGet('recipes');
    if (cached) recipes = cached;
    if (!isOnline) document.getElementById('offline-banner').style.display = 'block';
  }
  renderRecipesList();
}

function renderRecipesList() {
  const grid = document.getElementById('recipes-grid');
  if (!grid) return;
  let filtered = currentRecipeCat === 'all' ? recipes : recipes.filter(r => r.cat === currentRecipeCat);
  if (recipeSearchQuery.trim()) {
    const q = recipeSearchQuery.trim().toLowerCase();
    filtered = filtered.filter(r => r.title.toLowerCase().includes(q) || r.desc.toLowerCase().includes(q) || r.cat.toLowerCase().includes(q));
  }
  if (!filtered.length) { grid.innerHTML = '<p class="empty-msg" style="padding:40px;">没有匹配的食谱</p>'; return; }
  grid.innerHTML = filtered.map(r => `<div class="recipe-card"><span class="recipe-tag">${r.cat}</span><div class="recipe-header"><h3>${r.title}</h3><span class="recipe-calories">${r.calories}</span></div><div class="recipe-macros"><span>蛋白质<strong>${r.macros.protein}</strong></span><span>碳水<strong>${r.macros.carbs}</strong></span><span>脂肪<strong>${r.macros.fat}</strong></span></div><p>${r.desc}</p></div>`).join('');
}

document.querySelectorAll('[data-recipe-cat]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-recipe-cat]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentRecipeCat = btn.dataset.recipeCat;
    renderRecipesList();
  });
});
document.getElementById('recipes-search').addEventListener('input', e => { recipeSearchQuery = e.target.value; renderRecipesList(); });

// ============================
//  PROFILE
// ============================
async function loadProfileForm() {
  try { profile = await api('GET', '/profile'); } catch (e) { profile = null; }
  if (profile) {
    document.getElementById('p-gender').value = profile.gender;
    document.getElementById('p-age').value = profile.age;
    document.getElementById('p-height').value = profile.height;
    document.getElementById('p-weight').value = profile.weight;
  }
  updateBMRDisplay();
}

document.getElementById('btn-save-profile').addEventListener('click', async () => {
  const gender = document.getElementById('p-gender').value;
  const age = parseInt(document.getElementById('p-age').value) || 0;
  const height = parseFloat(document.getElementById('p-height').value) || 0;
  const weight = parseFloat(document.getElementById('p-weight').value) || 0;
  if (!age || !height || !weight) { showToast('请完整填写'); return; }
  try {
    await api('PUT', '/profile', { gender, age, height, weight });
    profile = { gender, age, height, weight };
    updateBMRDisplay();
    showToast('身体数据已保存');
  } catch (e) { showToast(e.message); }
});

function calcBMR() {
  if (!profile) return null;
  const { gender, age, height, weight } = profile;
  if (gender === 'male') return Math.round(10 * weight + 6.25 * height - 5 * age + 5);
  return Math.round(10 * weight + 6.25 * height - 5 * age - 161);
}

function updateBMRDisplay() {
  const bmr = calcBMR();
  const mult = { sedentary:1.2, light:1.375, moderate:1.55, heavy:1.725, athlete:1.9 };
  document.getElementById('bmr-value').textContent = bmr || '—';
  Object.keys(mult).forEach(k => {
    const el = document.getElementById('tdee-' + k);
    if (el) el.textContent = bmr ? Math.round(bmr * mult[k]) + ' kcal' : '—';
  });
}

// PRs
async function refreshPRList() {
  try { prs = await api('GET', '/prs'); } catch (e) { prs = []; }
  const container = document.getElementById('pr-list');
  if (!prs.length) { container.innerHTML = '<p class="empty-msg">暂无PR记录</p>'; return; }
  container.innerHTML = prs.map(p => `
    <div class="pr-item"><div class="pr-item-info"><strong>${p.name}</strong><span>${formatDate(p.date)} · ${p.reps}次</span></div>
    <div class="pr-item-weight">${p.weight}<small>kg</small></div><button class="pr-del" data-id="${p.id}">&times;</button></div>
  `).join('');
  container.querySelectorAll('.pr-del').forEach(b => b.addEventListener('click', async () => {
    try { await api('DELETE', '/prs/' + b.dataset.id); refreshPRList(); showToast('已删除'); } catch (e) { showToast(e.message); }
  }));
}

document.getElementById('pr-date').value = todayStr();
document.getElementById('btn-add-pr').addEventListener('click', async () => {
  const name = document.getElementById('pr-name').value.trim();
  const weight = parseFloat(document.getElementById('pr-weight').value) || 0;
  const reps = parseInt(document.getElementById('pr-reps').value) || 1;
  const date = document.getElementById('pr-date').value || todayStr();
  if (!name || !weight) { showToast('请填写动作名称和重量'); return; }
  try {
    await api('POST', '/prs', { name, weight, reps, date });
    document.getElementById('pr-name').value = '';
    document.getElementById('pr-weight').value = '';
    document.getElementById('pr-reps').value = '1';
    refreshPRList();
    showToast('PR已记录');
  } catch (e) { showToast(e.message); }
});

// ============================
//  ADMIN PANEL
// ============================
async function refreshAdminPanel() {
  try {
    const stats = await api('GET', '/admin/stats');
    document.getElementById('admin-total-users').textContent = stats.totalUsers;
    document.getElementById('admin-total-workouts').textContent = stats.totalWorkouts;
    document.getElementById('admin-total-meals').textContent = stats.totalMeals;
    document.getElementById('admin-active-today').textContent = stats.activeToday;

    const usersData = await api('GET', '/admin/users');
    renderAdminUserTable(usersData);

    const tipsData = await api('GET', '/tips');
    tips = tipsData;
    refreshAdminTipsList();

    const recipesData = await api('GET', '/recipes');
    recipes = recipesData;
    refreshAdminRecipesList();
  } catch (e) { showToast('加载管理面板失败: ' + e.message); }
}

function renderAdminUserTable(usersData) {
  const tableContainer = document.getElementById('admin-user-table');
  if (!usersData.length) { tableContainer.innerHTML = '<p class="empty-msg">暂无注册用户</p>'; return; }
  tableContainer.innerHTML = `<table class="admin-table"><thead><tr><th>用户</th><th>训练次数</th><th>饮食记录</th><th>身体数据</th><th>最近活跃</th><th>操作</th></tr></thead><tbody>
    ${usersData.map(r => `<tr>
      <td><div class="user-cell"><div class="admin-avatar" style="background:${r.color}">${r.name[0].toUpperCase()}</div><strong>${r.name}</strong></div></td>
      <td><span class="stat-badge">${r.workouts}</span></td><td><span class="stat-badge">${r.meals}</span></td>
      <td><span class="stat-badge ${r.hasProfile?'active':''}">${r.hasProfile?'已填写':'未填写'}</span></td>
      <td style="font-size:0.8rem;">${formatDate(r.lastDate)}</td>
      <td><button class="btn btn-ghost btn-sm admin-login-as" data-id="${r.id}">模拟登录</button>
      <button class="btn btn-ghost btn-sm admin-del-user" data-id="${r.id}" style="color:var(--danger);border-color:var(--danger);">删除</button></td></tr>`).join('')}
  </tbody></table>`;

  tableContainer.querySelectorAll('.admin-login-as').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        const data = await api('POST', '/admin/login-as/' + btn.dataset.id);
        token = data.token;
        currentUser = data.user;
        showApp();
      } catch (e) { showToast(e.message); }
    });
  });
  tableContainer.querySelectorAll('.admin-del-user').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('确定删除该用户及其全部数据吗？')) return;
      try { await api('DELETE', '/admin/users/' + btn.dataset.id); refreshAdminPanel(); showToast('已删除'); } catch (e) { showToast(e.message); }
    });
  });
}

// Admin tips
function refreshAdminTipsList() {
  const list = document.getElementById('admin-tips-list');
  if (!tips.length) { list.innerHTML = '<p class="empty-msg">暂无训练技巧</p>'; return; }
  list.innerHTML = tips.map((t, i) => `
    <div class="admin-item-row"><div class="item-info"><strong>${t.title}</strong><span>${t.cat}部 · ${t.level} · ${t.readTime}</span></div>
    <div class="item-actions"><button class="btn btn-ghost btn-sm edit-tip-btn" data-idx="${i}">编辑</button>
    <button class="btn btn-ghost btn-sm del-tip-btn" data-idx="${i}" style="color:var(--danger);border-color:var(--danger);">删除</button></div></div>
  `).join('');
  list.querySelectorAll('.edit-tip-btn').forEach(b => b.addEventListener('click', () => editTip(parseInt(b.dataset.idx))));
  list.querySelectorAll('.del-tip-btn').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('确定删除吗？')) return;
    try { await api('DELETE', '/tips/' + tips[parseInt(b.dataset.idx)].id); tips = await api('GET', '/tips'); refreshAdminTipsList(); showToast('已删除'); } catch (e) { showToast(e.message); }
  }));
}

function editTip(idx) {
  const t = tips[idx];
  document.getElementById('tip-edit-id').value = idx;
  document.getElementById('tip-edit-cat').value = t.cat;
  document.getElementById('tip-edit-level').value = t.level;
  document.getElementById('tip-edit-title').value = t.title;
  document.getElementById('tip-edit-body').value = t.body;
  document.getElementById('tip-edit-time').value = t.readTime;
  document.getElementById('admin-tip-form').classList.remove('hidden');
  window.scrollTo({ top: document.getElementById('admin-tip-form').offsetTop - 100, behavior: 'smooth' });
}

document.getElementById('btn-add-tip').addEventListener('click', () => {
  document.getElementById('tip-edit-id').value = '-1';
  document.getElementById('tip-edit-cat').value = '胸';
  document.getElementById('tip-edit-level').value = '基础';
  document.getElementById('tip-edit-title').value = '';
  document.getElementById('tip-edit-body').value = '';
  document.getElementById('tip-edit-time').value = '3 min';
  document.getElementById('admin-tip-form').classList.remove('hidden');
  window.scrollTo({ top: document.getElementById('admin-tip-form').offsetTop - 100, behavior: 'smooth' });
});

document.getElementById('btn-cancel-tip-edit').addEventListener('click', () => document.getElementById('admin-tip-form').classList.add('hidden'));

document.getElementById('btn-save-tip').addEventListener('click', async () => {
  const idx = parseInt(document.getElementById('tip-edit-id').value);
  const entry = {
    cat: document.getElementById('tip-edit-cat').value,
    level: document.getElementById('tip-edit-level').value,
    title: document.getElementById('tip-edit-title').value.trim(),
    body: document.getElementById('tip-edit-body').value.trim(),
    readTime: document.getElementById('tip-edit-time').value.trim() || '3 min',
  };
  if (!entry.title || !entry.body) { showToast('标题和内容不能为空'); return; }
  try {
    if (idx >= 0) await api('PUT', '/tips/' + tips[idx].id, entry);
    else await api('POST', '/tips', entry);
    tips = await api('GET', '/tips');
    document.getElementById('admin-tip-form').classList.add('hidden');
    refreshAdminTipsList();
    showToast(idx >= 0 ? '已更新' : '已发布');
  } catch (e) { showToast(e.message); }
});

// Admin recipes
function refreshAdminRecipesList() {
  const list = document.getElementById('admin-recipes-list');
  if (!recipes.length) { list.innerHTML = '<p class="empty-msg">暂无饮食推荐</p>'; return; }
  list.innerHTML = recipes.map((r, i) => `
    <div class="admin-item-row"><div class="item-info"><strong>${r.title}</strong><span>${r.cat} · ${r.calories} · P:${r.macros.protein} C:${r.macros.carbs} F:${r.macros.fat}</span></div>
    <div class="item-actions"><button class="btn btn-ghost btn-sm edit-recipe-btn" data-idx="${i}">编辑</button>
    <button class="btn btn-ghost btn-sm del-recipe-btn" data-idx="${i}" style="color:var(--danger);border-color:var(--danger);">删除</button></div></div>
  `).join('');
  list.querySelectorAll('.edit-recipe-btn').forEach(b => b.addEventListener('click', () => editRecipe(parseInt(b.dataset.idx))));
  list.querySelectorAll('.del-recipe-btn').forEach(b => b.addEventListener('click', async () => {
    if (!confirm('确定删除吗？')) return;
    try { await api('DELETE', '/recipes/' + recipes[parseInt(b.dataset.idx)].id); recipes = await api('GET', '/recipes'); refreshAdminRecipesList(); showToast('已删除'); } catch (e) { showToast(e.message); }
  }));
}

function editRecipe(idx) {
  const r = recipes[idx];
  document.getElementById('recipe-edit-id').value = idx;
  document.getElementById('recipe-edit-cat').value = r.cat;
  document.getElementById('recipe-edit-calories').value = r.calories;
  document.getElementById('recipe-edit-title').value = r.title;
  document.getElementById('recipe-edit-protein').value = r.macros.protein;
  document.getElementById('recipe-edit-carbs').value = r.macros.carbs;
  document.getElementById('recipe-edit-fat').value = r.macros.fat;
  document.getElementById('recipe-edit-desc').value = r.desc;
  document.getElementById('admin-recipe-form').classList.remove('hidden');
  window.scrollTo({ top: document.getElementById('admin-recipe-form').offsetTop - 100, behavior: 'smooth' });
}

document.getElementById('btn-add-recipe').addEventListener('click', () => {
  document.getElementById('recipe-edit-id').value = '-1';
  document.getElementById('recipe-edit-cat').value = '增肌';
  ['recipe-edit-calories','recipe-edit-title','recipe-edit-protein','recipe-edit-carbs','recipe-edit-fat','recipe-edit-desc'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('admin-recipe-form').classList.remove('hidden');
  window.scrollTo({ top: document.getElementById('admin-recipe-form').offsetTop - 100, behavior: 'smooth' });
});

document.getElementById('btn-cancel-recipe-edit').addEventListener('click', () => document.getElementById('admin-recipe-form').classList.add('hidden'));

document.getElementById('btn-save-recipe').addEventListener('click', async () => {
  const idx = parseInt(document.getElementById('recipe-edit-id').value);
  const entry = {
    cat: document.getElementById('recipe-edit-cat').value,
    calories: document.getElementById('recipe-edit-calories').value.trim() || '—',
    title: document.getElementById('recipe-edit-title').value.trim(),
    protein: document.getElementById('recipe-edit-protein').value.trim() || '—',
    carbs: document.getElementById('recipe-edit-carbs').value.trim() || '—',
    fat: document.getElementById('recipe-edit-fat').value.trim() || '—',
    desc: document.getElementById('recipe-edit-desc').value.trim(),
  };
  if (!entry.title || !entry.desc) { showToast('标题和描述不能为空'); return; }
  try {
    if (idx >= 0) await api('PUT', '/recipes/' + recipes[idx].id, entry);
    else await api('POST', '/recipes', entry);
    recipes = await api('GET', '/recipes');
    document.getElementById('admin-recipe-form').classList.add('hidden');
    refreshAdminRecipesList();
    showToast(idx >= 0 ? '已更新' : '已发布');
  } catch (e) { showToast(e.message); }
});

// ============================
//  INIT
// ============================
document.addEventListener('DOMContentLoaded', () => {
  showLoginScreen();

  // Enter key bindings
  document.getElementById('login-password').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('btn-login').click(); });
  document.getElementById('reg-password').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('btn-register').click(); });
  document.getElementById('admin-password').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('btn-admin-login').click(); });
});
