const express = require('express');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const sqlite3 = require('sqlite3').verbose();
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const PROJECT_ROOT = __dirname;
const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');
const DATA_DIR = path.join(PROJECT_ROOT, 'data');
const UPLOADS_DIR = path.join(PROJECT_ROOT, 'uploads');
const DATABASE_PATH = path.join(DATA_DIR, 'sports_portal.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const db = new sqlite3.Database(DATABASE_PATH, (error) => {
  if (error) {
    console.error('Could not open the database:', error.message);
    process.exit(1);
  }
  console.log(`Database: ${DATABASE_PATH}`);
});

db.serialize(() => {
  db.run('PRAGMA foreign_keys = ON');
  db.run(`CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usn TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS teachers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS sports_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    sport_name TEXT NOT NULL,
    years_experience INTEGER NOT NULL CHECK(years_experience BETWEEN 0 AND 50),
    achievements TEXT,
    certificate_path TEXT,
    photo_path TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS selected_players (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    sport_name TEXT NOT NULL,
    event_name TEXT NOT NULL,
    selected_by INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(student_id, sport_name, event_name),
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
    FOREIGN KEY (selected_by) REFERENCES teachers(id) ON DELETE CASCADE
  )`);

  const adminPassword = bcrypt.hashSync('admin123', 10);
  db.run(
    'INSERT OR IGNORE INTO teachers (username, password_hash) VALUES (?, ?)',
    ['admin', adminPassword]
  );
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(PUBLIC_DIR));
app.use('/uploads', express.static(UPLOADS_DIR));
app.use(session({
  secret: process.env.SESSION_SECRET || 'replace-this-secret-before-deployment',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: false, maxAge: 24 * 60 * 60 * 1000 }
}));

const allowedExtensions = new Set(['.jpg', '.jpeg', '.png', '.gif', '.pdf']);
const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/gif', 'application/pdf']);
const storage = multer.diskStorage({
  destination: (_request, _file, callback) => callback(null, UPLOADS_DIR),
  filename: (_request, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    callback(null, `${file.fieldname}-${Date.now()}-${Math.round(Math.random() * 1e9)}${extension}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_request, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    if (allowedExtensions.has(extension) && allowedMimeTypes.has(file.mimetype)) {
      callback(null, true);
    } else {
      callback(new Error('Only PDF, JPG, JPEG, PNG, and GIF files are allowed.'));
    }
  }
});
const recordUploads = upload.fields([{ name: 'certificate', maxCount: 1 }, { name: 'photo', maxCount: 1 }]);

function requireAuth(request, response, next) {
  if (!request.session.user) return response.status(401).json({ error: 'Please log in first.' });
  next();
}
function requireRole(role) {
  return (request, response, next) => {
    if (!request.session.user || request.session.user.type !== role) {
      return response.status(403).json({ error: `${role === 'student' ? 'Student' : 'Teacher'} access is required.` });
    }
    next();
  };
}
function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}
function experience(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 50 ? parsed : null;
}
function uploadedFile(request, fieldName) {
  return request.files?.[fieldName]?.[0]?.filename ?? null;
}
function removeUpload(filename) {
  if (!filename) return;
  const filePath = path.join(UPLOADS_DIR, path.basename(filename));
  fs.unlink(filePath, () => {});
}
function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function callback(error) {
      if (error) return reject(error);
      resolve({ id: this.lastID, changes: this.changes });
    });
  });
}
function get(sql, params = []) {
  return new Promise((resolve, reject) => db.get(sql, params, (error, row) => error ? reject(error) : resolve(row)));
}
function all(sql, params = []) {
  return new Promise((resolve, reject) => db.all(sql, params, (error, rows) => error ? reject(error) : resolve(rows)));
}

app.get('/', (_request, response) => response.sendFile(path.join(PUBLIC_DIR, 'index.html')));
app.get('/student-dashboard', requireRole('student'), (_request, response) => response.sendFile(path.join(PUBLIC_DIR, 'student-dashboard.html')));
app.get('/teacher-dashboard', requireRole('teacher'), (_request, response) => response.sendFile(path.join(PUBLIC_DIR, 'teacher-dashboard.html')));

app.post('/api/register', async (request, response, next) => {
  const usn = text(request.body.usn).toUpperCase();
  const name = text(request.body.name);
  const password = String(request.body.password || '');
  if (!usn || !name || password.length < 6) {
    return response.status(400).json({ error: 'USN, name, and a password of at least 6 characters are required.' });
  }
  try {
    const passwordHash = await bcrypt.hash(password, 10);
    await run('INSERT INTO students (usn, name, password_hash) VALUES (?, ?, ?)', [usn, name, passwordHash]);
    response.status(201).json({ message: 'Registration successful. You can now log in.' });
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed')) return response.status(409).json({ error: 'That USN is already registered.' });
    next(error);
  }
});

app.post('/api/login', async (request, response, next) => {
  const userType = text(request.body.userType);
  const identifier = text(request.body.identifier);
  const password = String(request.body.password || '');
  if (!['student', 'teacher'].includes(userType) || !identifier || !password) {
    return response.status(400).json({ error: 'Enter valid login details.' });
  }
  const isStudent = userType === 'student';
  try {
    const user = await get(
      `SELECT * FROM ${isStudent ? 'students' : 'teachers'} WHERE ${isStudent ? 'usn' : 'username'} = ?`,
      [identifier]
    );
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return response.status(401).json({ error: 'Invalid credentials.' });
    }
    request.session.user = {
      id: user.id,
      identifier: isStudent ? user.usn : user.username,
      name: isStudent ? user.name : user.username,
      type: userType
    };
    response.json({ redirectUrl: isStudent ? '/student-dashboard' : '/teacher-dashboard' });
  } catch (error) {
    next(error);
  }
});

app.post('/api/logout', (request, response, next) => {
  request.session.destroy((error) => {
    if (error) return next(error);
    response.clearCookie('connect.sid');
    response.json({ message: 'Logged out.' });
  });
});
app.get('/api/user', requireAuth, (request, response) => response.json(request.session.user));

app.get('/api/student/records', requireRole('student'), async (request, response, next) => {
  try {
    response.json(await all('SELECT * FROM sports_records WHERE student_id = ? ORDER BY created_at DESC, id DESC', [request.session.user.id]));
  } catch (error) { next(error); }
});

app.post('/api/student/records', requireRole('student'), recordUploads, async (request, response, next) => {
  const sportName = text(request.body.sport_name);
  const years = experience(request.body.years_experience);
  if (!sportName || years === null) return response.status(400).json({ error: 'Sport name and valid years of experience are required.' });
  try {
    const result = await run(
      `INSERT INTO sports_records (student_id, sport_name, years_experience, achievements, certificate_path, photo_path)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [request.session.user.id, sportName, years, text(request.body.achievements) || null, uploadedFile(request, 'certificate'), uploadedFile(request, 'photo')]
    );
    response.status(201).json({ message: 'Record saved successfully.', id: result.id });
  } catch (error) { next(error); }
});

app.put('/api/student/records/:id', requireRole('student'), recordUploads, async (request, response, next) => {
  const id = Number(request.params.id);
  const sportName = text(request.body.sport_name);
  const years = experience(request.body.years_experience);
  if (!Number.isInteger(id) || !sportName || years === null) return response.status(400).json({ error: 'Enter valid record details.' });
  try {
    const record = await get('SELECT * FROM sports_records WHERE id = ? AND student_id = ?', [id, request.session.user.id]);
    if (!record) return response.status(404).json({ error: 'Record not found.' });
    const certificate = uploadedFile(request, 'certificate') || record.certificate_path;
    const photo = uploadedFile(request, 'photo') || record.photo_path;
    await run(
      `UPDATE sports_records
       SET sport_name = ?, years_experience = ?, achievements = ?, certificate_path = ?, photo_path = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [sportName, years, text(request.body.achievements) || null, certificate, photo, id]
    );
    if (uploadedFile(request, 'certificate')) removeUpload(record.certificate_path);
    if (uploadedFile(request, 'photo')) removeUpload(record.photo_path);
    response.json({ message: 'Record updated successfully.' });
  } catch (error) { next(error); }
});

app.delete('/api/student/records/:id', requireRole('student'), async (request, response, next) => {
  const id = Number(request.params.id);
  if (!Number.isInteger(id)) return response.status(400).json({ error: 'Invalid record id.' });
  try {
    const record = await get('SELECT * FROM sports_records WHERE id = ? AND student_id = ?', [id, request.session.user.id]);
    if (!record) return response.status(404).json({ error: 'Record not found.' });
    await run('DELETE FROM sports_records WHERE id = ? AND student_id = ?', [id, request.session.user.id]);
    removeUpload(record.certificate_path);
    removeUpload(record.photo_path);
    response.json({ message: 'Record deleted successfully.' });
  } catch (error) { next(error); }
});

app.get('/api/teacher/records', requireRole('teacher'), async (_request, response, next) => {
  try {
    response.json(await all(`SELECT sr.*, s.usn, s.name AS student_name
      FROM sports_records sr JOIN students s ON s.id = sr.student_id
      ORDER BY sr.created_at DESC, sr.id DESC`));
  } catch (error) { next(error); }
});

app.post('/api/teacher/select-player', requireRole('teacher'), async (request, response, next) => {
  const studentId = Number(request.body.student_id);
  const sportName = text(request.body.sport_name);
  const eventName = text(request.body.event_name);
  if (!Number.isInteger(studentId) || !sportName || !eventName) return response.status(400).json({ error: 'Student, sport, and event name are required.' });
  try {
    const record = await get('SELECT id FROM sports_records WHERE student_id = ? AND sport_name = ?', [studentId, sportName]);
    if (!record) return response.status(404).json({ error: 'The student sports record was not found.' });
    await run('INSERT INTO selected_players (student_id, sport_name, event_name, selected_by) VALUES (?, ?, ?, ?)', [studentId, sportName, eventName, request.session.user.id]);
    response.status(201).json({ message: 'Player selected successfully.' });
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed')) return response.status(409).json({ error: 'This player is already selected for that event and sport.' });
    next(error);
  }
});

app.get('/api/teacher/selected-players', requireRole('teacher'), async (_request, response, next) => {
  try {
    response.json(await all(`SELECT sp.*, s.usn, s.name AS student_name
      FROM selected_players sp JOIN students s ON s.id = sp.student_id
      ORDER BY sp.created_at DESC, sp.id DESC`));
  } catch (error) { next(error); }
});

app.use((error, _request, response, _next) => {
  if (error instanceof multer.MulterError) return response.status(400).json({ error: error.message });
  if (error.message === 'Only PDF, JPG, JPEG, PNG, and GIF files are allowed.') return response.status(400).json({ error: error.message });
  console.error(error);
  response.status(500).json({ error: 'An unexpected server error occurred.' });
});

app.listen(PORT, () => {
  console.log(`Sports portal running at http://localhost:${PORT}`);
  console.log('Default teacher login: admin / admin123');
});
