const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Database = require('better-sqlite3');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'ironlog_secret_' + require('crypto').randomBytes(8).toString('hex');
const ADMIN_PW = process.env.ADMIN_PASSWORD || 'admin123';
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'ironlog.db');

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Database setup
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ---- Schema ----
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '#c49b4c',
    is_admin INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS workouts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    date TEXT NOT NULL,
    muscle TEXT NOT NULL,
    exercises TEXT NOT NULL DEFAULT '[]',
    created_at TEXT DEFAULT (datetime('now','localtime')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS meals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    date TEXT NOT NULL,
    type TEXT NOT NULL,
    foods TEXT NOT NULL DEFAULT '[]',
    created_at TEXT DEFAULT (datetime('now','localtime')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS profiles (
    user_id TEXT PRIMARY KEY,
    gender TEXT NOT NULL DEFAULT 'male',
    age INTEGER NOT NULL DEFAULT 25,
    height REAL NOT NULL DEFAULT 175,
    weight REAL NOT NULL DEFAULT 70,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS prs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    weight REAL NOT NULL,
    reps INTEGER NOT NULL DEFAULT 1,
    date TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS tips (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cat TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    readTime TEXT NOT NULL DEFAULT '3 min',
    level TEXT NOT NULL DEFAULT '基础',
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS recipes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cat TEXT NOT NULL,
    title TEXT NOT NULL,
    calories TEXT NOT NULL DEFAULT '',
    protein TEXT NOT NULL DEFAULT '',
    carbs TEXT NOT NULL DEFAULT '',
    fat TEXT NOT NULL DEFAULT '',
    desc TEXT NOT NULL DEFAULT '',
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );
`);

// ---- Seed default tips & recipes ----
const tipCount = db.prepare('SELECT COUNT(*) as c FROM tips').get().c;
if (tipCount === 0) {
  const defaultTips = [
    ['胸','杠铃卧推 — 完美胸肌的核心','肩胛骨全程收紧并下沉，杠铃下放点控制在乳头线，触胸轻碰即推。常见错误：肩膀前送、握距过宽。推荐握距：1.5倍肩宽。','4 min','进阶'],
    ['胸','上斜哑铃卧推 — 强化上胸的秘诀','上胸是多数人的弱项。板凳角度调至30–45度，超过45度三角肌前束会代偿过多。哑铃下放至胸肌有拉伸感，推起时意念集中在锁骨下方。','3 min','基础'],
    ['胸','双杠臂屈伸 — 被低估的下胸杀手','身体前倾30度能最大化下胸激活。下降至上臂平行地面即可，过低会过度拉伸肩关节囊。先确保自重能做3×15。','3 min','进阶'],
    ['胸','绳索夹胸 — 雕刻胸肌中缝','龙门架滑轮调至与肩同高，夹胸时双手在胸前交叉，顶峰收缩1-2秒。重量不宜过大——这是塑形动作，不是力量动作。','2 min','基础'],
    ['背','杠铃划船 — 打造厚度之王','俯身45度，杠铃沿大腿前侧上拉至下腹部。关键用肘部驱动、肩胛骨带动手臂，而非手臂发力。收下巴保护颈椎。','4 min','进阶'],
    ['背','引体向上零到十：完整进阶路线','第一阶段：悬垂肩胛激活→第二阶段：离心引体（5秒慢放）→第三阶段：弹力带辅助→第四阶段：标准引体。每周练3次，多数人8–12周突破。','4 min','基础'],
    ['背','高位下拉 vs 引体向上','做不了标准引体时用高位下拉打基础。能用弹力带辅助3×8引体后，优先引体——它募集更多稳定肌群，功能性更强。','3 min','基础'],
    ['背','硬拉腰痛？问题可能出在启动位','杠铃贴着胫骨上升，启动时臀部不要过低。反复腰痛可尝试六角杠铃或架拉，腰椎负荷更小。','5 min','进阶'],
    ['腿','杠铃深蹲 — 最容易被忽视的细节','肘部握在杠铃正下方建立上背架子；下蹲前深吸气屏住形成腹压柱；底部控制2秒停顿再发力，杜绝弹震借力。','4 min','进阶'],
    ['腿','保加利亚分腿蹲 — 臀腿均衡的黄金动作','后脚搭在30–40cm凳上，前脚跨步足够远。重心放前脚跟，上半身微前倾。对腰痛者比深蹲更友好。','3 min','基础'],
    ['腿','罗马尼亚硬拉 — 腘绳肌的精准刺激','膝盖保持微屈，臀部向后推而非向下蹲。杠铃贴着大腿下滑至胫骨中段，感觉腘绳肌拉伸即起。','3 min','进阶'],
    ['腿','腿举 — 安全冲大重量的技巧','双脚高位宽距侧重臀和腘绳肌，低位窄距侧重股四头肌。不要锁死膝盖，下放至90度。不要追求大重量做浅幅度。','2 min','基础'],
    ['肩','站姿杠铃推举 — 肩部力量的基石','杠铃在前束正上方，核心全程紧绷。锁定时头部穿过手臂之间。收紧臀部防止下背超伸。','4 min','进阶'],
    ['肩','侧平举 — 让你真正拥有宽肩','哑铃微前倾10度更好激活中束。肘部微屈不变，以肩为轴外展至与肩平——过高增加斜方肌代偿。','3 min','基础'],
    ['肩','面拉 — 拯救久坐族的肩袖保护神','绳索调到面部高度，双手正握外旋拉向面部。顶峰夹肩胛1-2秒。每周做2–3次矫正圆肩。','3 min','基础'],
    ['手臂','杠铃弯举 — 二头肌围度的核心','上臂夹紧身体两侧不动，纯粹以肘为轴弯举。避免身体后仰借力。离心阶段放慢3秒效果翻倍。','3 min','基础'],
    ['手臂','仰卧臂屈伸 — 三头肌长头最佳刺激','上臂保持固定指向天花板，屈肘下放至额头后方。过头位充分拉伸长头——臂围增长的关键。','3 min','进阶'],
    ['手臂','锤式弯举 — 打造前臂与肱肌','对握侧重肱肌和肱桡肌，增厚手臂同时强化握力，对硬拉和引体向上一举多得。','2 min','基础'],
    ['核心','平板支撑 — 做对了才是核心训练','骨盆后倾激活腹横肌，肩胛前伸臀部夹紧。先追求质量60秒，而非抖着撑3分钟。','2 min','基础'],
    ['核心','健腹轮 — 核心抗伸展之王','核心全程紧绷防止腰部塌陷，靠手臂推出和拉回。新手跪姿半程，每组做力竭前1次停止保护腰椎。','3 min','进阶'],
    ['核心','悬垂举腿 — 雕刻下腹的终极动作','双腿直腿上举至与地面平行。关键是骨盆后倾而非单纯抬腿——后者只用到髋屈肌。屈膝变体适合新手。','3 min','进阶'],
    ['全身','新手最有效的训练计划：三分化','每周3次全身训练比五分化更适合新手。每次4–5个复合动作，3–4组×8–12次。频率高＝神经适应快。','4 min','基础'],
    ['全身','渐进式超负荷 — 进步的唯一法则','增加重量/次数/组数/频率/缩短组休。核心是记录每次训练数据，确保长期趋势向上。','3 min','基础'],
    ['全身','平台期突破：周期性训练入门','4–6周从高次数渐进到低次数，最后1周减载。波动式更灵活：一周内穿插力量日和肌肥大日。','5 min','进阶'],
    ['全身','减脂期保住肌肉的黄金法则','热量缺口≤500kcal/天；蛋白2.2–2.6g/kg；保持强度只减容量；有氧从低强度开始。禁忌：同时大幅降热量和猛加有氧。','4 min','进阶'],
    ['全身','睡眠 — 最被低估的免费补剂','深度睡眠时生长激素分泌最旺。<6小时睡眠睾酮降10–15%。睡前远离屏幕，室温18–22°C，固定作息。','3 min','基础'],
    ['全身','三大项力量参考标准','中级(1–2年系统训练)：卧推=1倍体重，深蹲=1.5倍，硬拉=2倍。但不用焦虑——比昨天强1kg就对了。','2 min','基础'],
    ['全身','减载周 — 不是偷懒是聪明的训练','每6–8周减载：重量降至50–60%，组数次数不变。神经系统和结缔组织需要恢复窗口，减载后往往突破新PR。','3 min','进阶'],
  ];
  const insert = db.prepare('INSERT INTO tips (cat, title, body, readTime, level) VALUES (?,?,?,?,?)');
  for (const t of defaultTips) insert.run(...t);
}

const recipeCount = db.prepare('SELECT COUNT(*) as c FROM recipes').get().c;
if (recipeCount === 0) {
  const defaultRecipes = [
    ['增肌','鸡胸肉蔬菜糙米饭','~550 kcal','48g','55g','12g','150g鸡胸肉腌制15分钟少油煎至金黄，搭配100g糙米饭、200g西兰花。提前一晚备好。'],
    ['增肌','牛肉土豆燕麦能量碗','~680 kcal','52g','65g','18g','瘦牛肉末150g加洋葱炒熟，搭配烤土豆200g、牛油果半个。淋希腊酸奶，训练后1小时首选。'],
    ['增肌','三文鱼藜麦牛油果碗','~620 kcal','42g','48g','24g','三文鱼150g烤15分钟(180°C)，配藜麦80g、牛油果半个、毛豆50g。Omega-3减炎症。'],
    ['增肌','牛排红薯西兰花','~650 kcal','55g','50g','22g','瘦牛排200g煎五分熟醒肉5分钟，配烤红薯250g、清炒西兰花。牛排富含肌酸和锌。'],
    ['增肌','鸡腿肉意面','~720 kcal','48g','72g','20g','去皮鸡腿肉200g切丁炒熟，意面100g(干重)煮al dente，番茄酱+帕玛森芝士。训练日高碳水首选。'],
    ['减脂','低卡虾仁蔬菜炒蛋','~320 kcal','38g','10g','14g','虾仁100g+全蛋2个+蛋清4个，加菠菜蘑菇彩椒快炒。只放盐和黑胡椒，喷油壶控量。5分钟完成。'],
    ['减脂','鸡腿肉魔芋丝沙拉','~280 kcal','35g','8g','10g','去皮鸡腿肉150g烤熟切条，魔芋丝200g焯水。加黄瓜生菜番茄，淋柠檬汁+薄盐酱油。'],
    ['减脂','豆腐菌菇味噌汤配糙米','~350 kcal','28g','42g','9g','嫩豆腐200g+金针菇香菇蟹味菇各50g，味噌酱1勺调汤。配半碗糙米饭。低热量高饱腹。'],
    ['减脂','番茄龙利鱼汤','~260 kcal','32g','12g','8g','龙利鱼柳200g切块，番茄2个炒出红油加水煮开，放鱼块金针菇煮3分钟。一锅端高蛋白低脂汤。'],
    ['减脂','鸡胸肉凯撒沙拉(低卡版)','~310 kcal','42g','12g','10g','烤鸡胸150g撕条+罗马生菜+圣女果+半个牛油果。酱汁:希腊酸奶2勺+柠檬汁+蒜末+黑胡椒。'],
    ['快手','隔夜燕麦杯(4种口味)','~420 kcal','25g','55g','12g','燕麦50g+牛奶150ml+奇亚籽10g+一勺蛋白粉冷藏过夜。口味:蓝莓+杏仁/香蕉+花生酱/苹果+肉桂/抹茶+红豆。'],
    ['快手','一周备餐:烤鸡胸便当×5','~500 kcal','45g','50g','12g','周日一次备5份:鸡胸肉700g切块腌制烤熟，红薯5个蒸好，西兰花焯水。分装保鲜盒冷藏。'],
    ['快手','训练后蛋白奶昔公式','~350 kcal','35g','40g','6g','一勺蛋白粉(25g)+香蕉1根+燕麦30g+牛奶250ml搅拌30秒。训练后30分钟黄金窗口。'],
    ['快手','电饭煲一锅出:鸡胸蔬菜焖饭','~520 kcal','40g','58g','10g','糙米100g+鸡胸肉丁150g+胡萝卜丁+香菇+青豆入电饭煲，水量略少于平时。全程不用看火。'],
    ['快手','水煮蛋×6+即食鸡胸:懒人餐','~450 kcal','58g','6g','22g','周末煮好一周蛋(冷水下锅沸后6分钟溏心/8分钟全熟)，搭配即食鸡胸和黄瓜。2分钟搞定一餐。'],
    ['补剂','训练前最佳补剂组合','~10 kcal','0g','2g','0g','训练前30分钟:咖啡因100-200mg(黑咖啡)+丙氨酸3g+肌酸5g。不要空腹喝咖啡。'],
    ['补剂','蛋白粉选购避坑指南','—','—','—','—','蛋白质含量>75%；首选浓缩乳清(WPC)或分离乳清(WPI)；警惕廉价氨基酸掺杂；有第三方检测更可靠。'],
    ['补剂','肌酸 — 最被科学验证的补剂','—','—','—','—','一水肌酸每天5g长期服用不需要冲击期。提升力量和高强度运动表现，对认知也有益。'],
    ['补剂','支链氨基酸(BCAA)有必要吗','~20 kcal','5g','0g','0g','蛋白质摄入充足(>1.6g/kg体重)时BCAA基本没用。唯一有用场景:空腹训练时减少肌肉分解。'],
  ];
  const insert = db.prepare('INSERT INTO recipes (cat, title, calories, protein, carbs, fat, desc) VALUES (?,?,?,?,?,?,?)');
  for (const r of defaultRecipes) insert.run(...r);
}

// ---- JWT Middleware ----
function authMiddleware(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: '未登录' });
  }
  try {
    const decoded = jwt.verify(header.split(' ')[1], JWT_SECRET);
    req.userId = decoded.id;
    req.isAdmin = decoded.isAdmin || false;
    next();
  } catch (e) {
    return res.status(401).json({ error: '登录已过期' });
  }
}

function adminMiddleware(req, res, next) {
  if (!req.isAdmin) return res.status(403).json({ error: '需要管理员权限' });
  next();
}

// ==========================================
//  AUTH ROUTES
// ==========================================

// Get all users (for login screen)
// User list is admin-only (privacy: don't expose all users to everyone)
app.get('/api/users', authMiddleware, adminMiddleware, (req, res) => {
  const users = db.prepare('SELECT id, name, color, is_admin, password FROM users ORDER BY created_at').all();
  res.json(users.map(u => ({
    id: u.id, name: u.name, color: u.color, is_admin: !!u.is_admin,
    hasPassword: !!u.password
  })));
});

// Register
app.post('/api/register', (req, res) => {
  const { name, password } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: '请输入昵称' });
  if (!password || password.length < 2) return res.status(400).json({ error: '密码至少2位' });

  const existing = db.prepare('SELECT id FROM users WHERE name = ?').get(name.trim());
  if (existing) return res.status(400).json({ error: '该昵称已存在' });

  const colors = ['#c49b4c','#6ba5b4','#b47a6b','#7ba46b','#a47bb4','#b4a56b','#6b8fb4','#b46b8f'];
  const totalUsers = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  const id = 'u_' + Date.now();
  const hash = bcrypt.hashSync(password, 10);

  db.prepare('INSERT INTO users (id, name, password, color) VALUES (?,?,?,?)').run(id, name.trim(), hash, colors[totalUsers % colors.length]);
  const token = jwt.sign({ id, isAdmin: false }, JWT_SECRET, { expiresIn: '30d' });

  res.json({ token, user: { id, name: name.trim(), color: colors[totalUsers % colors.length], isAdmin: false } });
});

// Login
app.post('/api/login', (req, res) => {
  const { name, password } = req.body;
  if (!name) return res.status(400).json({ error: '请输入用户名' });

  const user = db.prepare('SELECT * FROM users WHERE name = ?').get(name.trim());
  if (!user) return res.status(400).json({ error: '用户不存在' });

  // Legacy users without password
  if (!user.password) {
    const token = jwt.sign({ id: user.id, isAdmin: !!user.is_admin }, JWT_SECRET, { expiresIn: '30d' });
    return res.json({ token, user: { id: user.id, name: user.name, color: user.color, isAdmin: !!user.is_admin } });
  }

  if (!password) return res.status(400).json({ error: '请输入密码' });
  if (!bcrypt.compareSync(password, user.password)) return res.status(400).json({ error: '密码错误' });

  const token = jwt.sign({ id: user.id, isAdmin: !!user.is_admin }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token, user: { id: user.id, name: user.name, color: user.color, isAdmin: !!user.is_admin } });
});

// Admin login
app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  if (password !== ADMIN_PW) return res.status(400).json({ error: '密码错误' });
  const token = jwt.sign({ id: 'admin', isAdmin: true }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token, user: { id: 'admin', name: '管理员', color: '#a04040', isAdmin: true } });
});

// Admin change password
app.put('/api/admin/password', authMiddleware, adminMiddleware, (req, res) => {
  // Admin password is stored in memory/server env for simplicity
  // For a real app this would be in DB. We'll keep it simple.
  res.json({ error: '管理密码请通过环境变量或服务器配置修改' });
});

// ==========================================
//  WORKOUT ROUTES
// ==========================================
app.get('/api/workouts', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT * FROM workouts WHERE user_id = ? ORDER BY date DESC').all(req.userId);
  res.json(rows.map(r => ({ ...r, exercises: JSON.parse(r.exercises) })));
});

app.post('/api/workouts', authMiddleware, (req, res) => {
  const { date, muscle, exercises } = req.body;
  if (!date || !muscle || !exercises || !exercises.length) return res.status(400).json({ error: '数据不完整' });
  const result = db.prepare('INSERT INTO workouts (user_id, date, muscle, exercises) VALUES (?,?,?,?)').run(req.userId, date, muscle, JSON.stringify(exercises));
  res.json({ id: result.lastInsertRowid });
});

app.put('/api/workouts/:id', authMiddleware, (req, res) => {
  const { date, muscle, exercises } = req.body;
  const existing = db.prepare('SELECT * FROM workouts WHERE id = ? AND user_id = ?').get(req.params.id, req.userId);
  if (!existing) return res.status(404).json({ error: '记录不存在' });
  db.prepare('UPDATE workouts SET date=?, muscle=?, exercises=? WHERE id=? AND user_id=?').run(date, muscle, JSON.stringify(exercises), req.params.id, req.userId);
  res.json({ ok: true });
});

app.delete('/api/workouts/:id', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM workouts WHERE id = ? AND user_id = ?').run(req.params.id, req.userId);
  res.json({ ok: true });
});

// ==========================================
//  MEAL ROUTES
// ==========================================
app.get('/api/meals', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT * FROM meals WHERE user_id = ? ORDER BY date DESC').all(req.userId);
  res.json(rows.map(r => ({ ...r, foods: JSON.parse(r.foods) })));
});

app.post('/api/meals', authMiddleware, (req, res) => {
  const { date, type, foods } = req.body;
  if (!date || !type || !foods || !foods.length) return res.status(400).json({ error: '数据不完整' });
  const result = db.prepare('INSERT INTO meals (user_id, date, type, foods) VALUES (?,?,?,?)').run(req.userId, date, type, JSON.stringify(foods));
  res.json({ id: result.lastInsertRowid });
});

app.put('/api/meals/:id', authMiddleware, (req, res) => {
  const { date, type, foods } = req.body;
  const existing = db.prepare('SELECT * FROM meals WHERE id = ? AND user_id = ?').get(req.params.id, req.userId);
  if (!existing) return res.status(404).json({ error: '记录不存在' });
  db.prepare('UPDATE meals SET date=?, type=?, foods=? WHERE id=? AND user_id=?').run(date, type, JSON.stringify(foods), req.params.id, req.userId);
  res.json({ ok: true });
});

app.delete('/api/meals/:id', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM meals WHERE id = ? AND user_id = ?').run(req.params.id, req.userId);
  res.json({ ok: true });
});

// ==========================================
//  PROFILE ROUTES
// ==========================================
app.get('/api/profile', authMiddleware, (req, res) => {
  const row = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(req.userId);
  res.json(row || null);
});

app.put('/api/profile', authMiddleware, (req, res) => {
  const { gender, age, height, weight } = req.body;
  if (!age || !height || !weight) return res.status(400).json({ error: '数据不完整' });
  const existing = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(req.userId);
  if (existing) {
    db.prepare('UPDATE profiles SET gender=?, age=?, height=?, weight=? WHERE user_id=?').run(gender, age, height, weight, req.userId);
  } else {
    db.prepare('INSERT INTO profiles (user_id, gender, age, height, weight) VALUES (?,?,?,?,?)').run(req.userId, gender, age, height, weight);
  }
  res.json({ ok: true });
});

// ==========================================
//  PR ROUTES
// ==========================================
app.get('/api/prs', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT * FROM prs WHERE user_id = ? ORDER BY weight DESC').all(req.userId);
  res.json(rows);
});

app.post('/api/prs', authMiddleware, (req, res) => {
  const { name, weight, reps, date } = req.body;
  if (!name || !weight) return res.status(400).json({ error: '数据不完整' });
  const result = db.prepare('INSERT INTO prs (user_id, name, weight, reps, date) VALUES (?,?,?,?,?)').run(req.userId, name, weight, reps || 1, date);
  res.json({ id: result.lastInsertRowid });
});

app.delete('/api/prs/:id', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM prs WHERE id = ? AND user_id = ?').run(req.params.id, req.userId);
  res.json({ ok: true });
});

// ==========================================
//  TIPS ROUTES (read all, admin write)
// ==========================================
app.get('/api/tips', (req, res) => {
  const rows = db.prepare('SELECT * FROM tips ORDER BY id').all();
  res.json(rows);
});

app.post('/api/tips', authMiddleware, adminMiddleware, (req, res) => {
  const { cat, title, body, readTime, level } = req.body;
  if (!cat || !title || !body) return res.status(400).json({ error: '数据不完整' });
  db.prepare('INSERT INTO tips (cat, title, body, readTime, level) VALUES (?,?,?,?,?)').run(cat, title, body, readTime || '3 min', level || '基础');
  res.json({ ok: true });
});

app.put('/api/tips/:id', authMiddleware, adminMiddleware, (req, res) => {
  const { cat, title, body, readTime, level } = req.body;
  db.prepare('UPDATE tips SET cat=?, title=?, body=?, readTime=?, level=? WHERE id=?').run(cat, title, body, readTime, level, req.params.id);
  res.json({ ok: true });
});

app.delete('/api/tips/:id', authMiddleware, adminMiddleware, (req, res) => {
  db.prepare('DELETE FROM tips WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ==========================================
//  RECIPES ROUTES (read all, admin write)
// ==========================================
app.get('/api/recipes', (req, res) => {
  const rows = db.prepare('SELECT * FROM recipes ORDER BY id').all();
  res.json(rows.map(r => ({
    ...r,
    macros: { protein: r.protein, carbs: r.carbs, fat: r.fat }
  })));
});

app.post('/api/recipes', authMiddleware, adminMiddleware, (req, res) => {
  const { cat, title, calories, protein, carbs, fat, desc } = req.body;
  if (!cat || !title || !desc) return res.status(400).json({ error: '数据不完整' });
  db.prepare('INSERT INTO recipes (cat, title, calories, protein, carbs, fat, desc) VALUES (?,?,?,?,?,?,?)').run(cat, title, calories || '', protein || '', carbs || '', fat || '', desc);
  res.json({ ok: true });
});

app.put('/api/recipes/:id', authMiddleware, adminMiddleware, (req, res) => {
  const { cat, title, calories, protein, carbs, fat, desc } = req.body;
  db.prepare('UPDATE recipes SET cat=?, title=?, calories=?, protein=?, carbs=?, fat=?, desc=? WHERE id=?').run(cat, title, calories, protein, carbs, fat, desc, req.params.id);
  res.json({ ok: true });
});

app.delete('/api/recipes/:id', authMiddleware, adminMiddleware, (req, res) => {
  db.prepare('DELETE FROM recipes WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ==========================================
//  ADMIN: USER MANAGEMENT
// ==========================================
app.get('/api/admin/users', authMiddleware, adminMiddleware, (req, res) => {
  const users = db.prepare('SELECT id, name, color, is_admin, created_at FROM users WHERE is_admin = 0 ORDER BY created_at').all();
  const result = users.map(u => {
    const wCount = db.prepare('SELECT COUNT(*) as c FROM workouts WHERE user_id = ?').get(u.id).c;
    const mCount = db.prepare('SELECT COUNT(*) as c FROM meals WHERE user_id = ?').get(u.id).c;
    const profile = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(u.id);
    const lastW = db.prepare('SELECT date FROM workouts WHERE user_id = ? ORDER BY date DESC LIMIT 1').get(u.id);
    const lastM = db.prepare('SELECT date FROM meals WHERE user_id = ? ORDER BY date DESC LIMIT 1').get(u.id);
    let lastDate = '—';
    if (lastW || lastM) {
      const dates = [lastW?.date, lastM?.date].filter(Boolean).sort().reverse();
      lastDate = dates[0];
    }
    return { ...u, workouts: wCount, meals: mCount, hasProfile: !!profile, lastDate };
  });
  res.json(result);
});

app.post('/api/admin/login-as/:userId', authMiddleware, adminMiddleware, (req, res) => {
  const user = db.prepare('SELECT id, name, color, is_admin FROM users WHERE id = ?').get(req.params.userId);
  if (!user) return res.status(404).json({ error: '用户不存在' });
  const token = jwt.sign({ id: user.id, isAdmin: false }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token, user: { id: user.id, name: user.name, color: user.color, isAdmin: false } });
});

app.delete('/api/admin/users/:userId', authMiddleware, adminMiddleware, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ? AND is_admin = 0').get(req.params.userId);
  if (!user) return res.status(404).json({ error: '用户不存在' });
  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.userId);
  res.json({ ok: true });
});

app.get('/api/admin/stats', authMiddleware, adminMiddleware, (req, res) => {
  const totalUsers = db.prepare('SELECT COUNT(*) as c FROM users WHERE is_admin = 0').get().c;
  const totalWorkouts = db.prepare('SELECT COUNT(*) as c FROM workouts').get().c;
  const totalMeals = db.prepare('SELECT COUNT(*) as c FROM meals').get().c;
  const today = new Date().toISOString().split('T')[0];
  const activeToday = db.prepare(`
    SELECT COUNT(DISTINCT user_id) as c FROM (
      SELECT user_id FROM workouts WHERE date = ?
      UNION
      SELECT user_id FROM meals WHERE date = ?
    )
  `).get(today, today).c;
  res.json({ totalUsers, totalWorkouts, totalMeals, activeToday });
});

// Food database (static)
app.get('/api/food-db', (req, res) => {
  res.json([
    { name:'鸡胸肉',kcal:133,protein:31,carbs:0,fat:1.2 },{ name:'鸡腿肉(去皮)',kcal:150,protein:26,carbs:0,fat:5 },
    { name:'鸡腿肉(带皮)',kcal:220,protein:20,carbs:0,fat:16 },{ name:'鸡蛋白',kcal:48,protein:11,carbs:0.7,fat:0 },
    { name:'鸡蛋(整颗)',kcal:144,protein:13.3,carbs:1.5,fat:9.5 },{ name:'瘦牛肉(生)',kcal:125,protein:22,carbs:0,fat:4 },
    { name:'牛腱肉',kcal:130,protein:23,carbs:0,fat:4.5 },{ name:'牛腩',kcal:280,protein:17,carbs:0,fat:23 },
    { name:'瘦猪肉(里脊)',kcal:143,protein:20,carbs:0,fat:6.5 },{ name:'猪瘦肉(腿肉)',kcal:150,protein:21,carbs:0,fat:7 },
    { name:'五花肉',kcal:350,protein:15,carbs:0,fat:32 },{ name:'三文鱼',kcal:208,protein:20,carbs:0,fat:14 },
    { name:'龙利鱼/巴沙鱼',kcal:82,protein:15,carbs:0,fat:2.5 },{ name:'金枪鱼(水浸罐头)',kcal:116,protein:26,carbs:0,fat:1 },
    { name:'虾仁',kcal:60,protein:14,carbs:0,fat:0.5 },{ name:'牛奶(全脂)',kcal:65,protein:3.2,carbs:4.8,fat:3.5 },
    { name:'牛奶(脱脂)',kcal:35,protein:3.5,carbs:5,fat:0.1 },{ name:'酸奶(原味)',kcal:72,protein:3.5,carbs:12,fat:2.5 },
    { name:'希腊酸奶',kcal:97,protein:10,carbs:4,fat:4 },{ name:'奶酪(cheddar)',kcal:400,protein:25,carbs:1.5,fat:33 },
    { name:'米饭(熟)',kcal:116,protein:2.6,carbs:26,fat:0.3 },{ name:'糙米饭(熟)',kcal:123,protein:2.7,carbs:25,fat:1 },
    { name:'馒头',kcal:223,protein:7,carbs:44,fat:1.5 },{ name:'全麦面包',kcal:247,protein:9,carbs:41,fat:3 },
    { name:'白面包',kcal:266,protein:8,carbs:49,fat:3.5 },{ name:'燕麦(生)',kcal:377,protein:13,carbs:62,fat:7 },
    { name:'燕麦片(即食)',kcal:375,protein:12,carbs:60,fat:8 },{ name:'红薯',kcal:86,protein:1.6,carbs:20,fat:0.1 },
    { name:'紫薯',kcal:82,protein:1.5,carbs:19,fat:0.1 },{ name:'土豆',kcal:76,protein:2,carbs:17,fat:0.1 },
    { name:'玉米(熟)',kcal:112,protein:4,carbs:22,fat:1.5 },{ name:'意大利面(熟)',kcal:131,protein:5,carbs:25,fat:1 },
    { name:'藜麦(熟)',kcal:120,protein:4.4,carbs:21,fat:2 },{ name:'荞麦面(熟)',kcal:110,protein:4,carbs:22,fat:0.8 },
    { name:'南瓜',kcal:26,protein:1,carbs:5.5,fat:0.1 },{ name:'豆腐(嫩)',kcal:62,protein:6,carbs:2,fat:3.5 },
    { name:'豆腐(老)',kcal:82,protein:8,carbs:2.5,fat:4.5 },{ name:'毛豆(熟)',kcal:131,protein:12,carbs:8,fat:5 },
    { name:'豆浆(无糖)',kcal:30,protein:3,carbs:1.5,fat:1.5 },{ name:'豆腐皮',kcal:250,protein:24,carbs:8,fat:14 },
    { name:'西兰花',kcal:34,protein:2.8,carbs:4,fat:0.4 },{ name:'菠菜',kcal:23,protein:2.9,carbs:2,fat:0.4 },
    { name:'生菜',kcal:15,protein:1.2,carbs:1.5,fat:0.2 },{ name:'黄瓜',kcal:16,protein:0.7,carbs:2.5,fat:0.1 },
    { name:'番茄',kcal:18,protein:1,carbs:3.5,fat:0.2 },{ name:'胡萝卜',kcal:41,protein:0.9,carbs:9,fat:0.2 },
    { name:'彩椒',kcal:26,protein:1,carbs:4.5,fat:0.2 },{ name:'蘑菇',kcal:22,protein:3,carbs:2,fat:0.3 },
    { name:'金针菇',kcal:32,protein:2.5,carbs:4,fat:0.4 },{ name:'杏鲍菇',kcal:35,protein:2,carbs:5,fat:0.5 },
    { name:'香蕉',kcal:93,protein:1.2,carbs:22,fat:0.2 },{ name:'苹果',kcal:53,protein:0.3,carbs:13,fat:0.2 },
    { name:'蓝莓',kcal:57,protein:0.7,carbs:13,fat:0.3 },{ name:'牛油果',kcal:160,protein:2,carbs:8.5,fat:15 },
    { name:'橙子',kcal:47,protein:0.9,carbs:10,fat:0.1 },{ name:'葡萄',kcal:67,protein:0.6,carbs:16,fat:0.2 },
    { name:'杏仁',kcal:579,protein:21,carbs:19,fat:50 },{ name:'核桃',kcal:654,protein:15,carbs:11,fat:65 },
    { name:'花生',kcal:567,protein:26,carbs:13,fat:49 },{ name:'花生酱',kcal:588,protein:25,carbs:17,fat:50 },
    { name:'橄榄油',kcal:884,protein:0,carbs:0,fat:100 },{ name:'黄油',kcal:717,protein:0.5,carbs:0.1,fat:81 },
    { name:'蜂蜜',kcal:304,protein:0.3,carbs:75,fat:0 },{ name:'蛋白粉(乳清)',kcal:380,protein:75,carbs:10,fat:5 },
    { name:'黑巧克力(70%)',kcal:550,protein:8,carbs:30,fat:42 },{ name:'橙汁',kcal:45,protein:0.7,carbs:10,fat:0.1 },
    { name:'运动饮料',kcal:26,protein:0,carbs:6.5,fat:0 },{ name:'白砂糖',kcal:387,protein:0,carbs:100,fat:0 },
  ]);
});

// Health check (for cloud platforms)
app.get('/health', (req, res) => res.json({ status: 'ok', timestamp: Date.now() }));

// SPA fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start server
app.listen(PORT, '0.0.0.0', () => {
  const localIP = getLocalIP();
  console.log(`
  ╔══════════════════════════════════════════╗
  ║        IRONLOG 健身管理系统 v2.0         ║
  ╠══════════════════════════════════════════╣
  ║  本机访问:                              ║
  ║  http://localhost:${PORT}                  ║
  ║                                        ║
  ║  局域网好友访问:                        ║
  ║  http://${localIP}:${PORT}             ║
  ║                                        ║
  ║  管理员密码: ${ADMIN_PW}                       ║
  ╚══════════════════════════════════════════╝

  💡 分享给外网好友? 在终端运行:
     npx localtunnel --port ${PORT}
     npx cloudflared tunnel --url http://localhost:${PORT}
  `);
});

function getLocalIP() {
  const { networkInterfaces } = require('os');
  for (const name of Object.values(networkInterfaces())) {
    for (const iface of name) {
      if (iface.family === 'IPv4' && !iface.internal) return iface.address;
    }
  }
  return 'localhost';
}
