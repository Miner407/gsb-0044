const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const dataDir = path.join(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'risk.db');
const db = new sqlite3.Database(dbPath);

function initDatabase() {
  return new Promise((resolve, reject) => {
    db.serialize(() => {
      db.run(`
        CREATE TABLE IF NOT EXISTS projects (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          description TEXT,
          owner TEXT,
          created_at TEXT DEFAULT (datetime('now', 'localtime')),
          updated_at TEXT DEFAULT (datetime('now', 'localtime'))
        )
      `);
      
      db.run(`
        CREATE TABLE IF NOT EXISTS risks (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          project_id INTEGER NOT NULL,
          title TEXT NOT NULL,
          description TEXT,
          impact_scope TEXT,
          probability INTEGER NOT NULL DEFAULT 1,
          impact_level INTEGER NOT NULL DEFAULT 1,
          risk_score INTEGER NOT NULL DEFAULT 1,
          risk_color TEXT NOT NULL DEFAULT 'green',
          owner TEXT,
          status TEXT NOT NULL DEFAULT 'identified',
          deadline TEXT,
          created_at TEXT DEFAULT (datetime('now', 'localtime')),
          updated_at TEXT DEFAULT (datetime('now', 'localtime')),
          FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
        )
      `);
      
      db.run(`
        CREATE TABLE IF NOT EXISTS rectification_measures (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          risk_id INTEGER NOT NULL,
          content TEXT NOT NULL,
          owner TEXT,
          deadline TEXT,
          status TEXT NOT NULL DEFAULT 'pending',
          created_at TEXT DEFAULT (datetime('now', 'localtime')),
          updated_at TEXT DEFAULT (datetime('now', 'localtime')),
          FOREIGN KEY (risk_id) REFERENCES risks(id) ON DELETE CASCADE
        )
      `);
      
      db.run(`
        CREATE TABLE IF NOT EXISTS status_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          risk_id INTEGER NOT NULL,
          from_status TEXT,
          to_status TEXT NOT NULL,
          operator TEXT,
          remark TEXT,
          created_at TEXT DEFAULT (datetime('now', 'localtime')),
          FOREIGN KEY (risk_id) REFERENCES risks(id) ON DELETE CASCADE
        )
      `);
      
      db.run(`
        CREATE TABLE IF NOT EXISTS delay_applications (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          risk_id INTEGER NOT NULL,
          reason TEXT NOT NULL,
          new_deadline TEXT NOT NULL,
          applicant TEXT,
          status TEXT NOT NULL DEFAULT 'pending',
          approver TEXT,
          approve_remark TEXT,
          created_at TEXT DEFAULT (datetime('now', 'localtime')),
          updated_at TEXT DEFAULT (datetime('now', 'localtime')),
          FOREIGN KEY (risk_id) REFERENCES risks(id) ON DELETE CASCADE
        )
      `);
      
      db.run(`
        CREATE TABLE IF NOT EXISTS review_records (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          risk_id INTEGER NOT NULL,
          reviewer TEXT,
          result TEXT NOT NULL,
          remark TEXT,
          created_at TEXT DEFAULT (datetime('now', 'localtime')),
          FOREIGN KEY (risk_id) REFERENCES risks(id) ON DELETE CASCADE
        )
      `, (err) => {
        if (err) reject(err);
        else {
          console.log('数据库初始化完成');
          resolve();
        }
      });
    });
  });
}

function calculateRiskScore(probability, impactLevel) {
  const score = probability * impactLevel;
  let color;
  if (score <= 3) {
    color = 'green';
  } else if (score <= 8) {
    color = 'yellow';
  } else if (score <= 15) {
    color = 'orange';
  } else {
    color = 'red';
  }
  return { score, color };
}

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function(err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

function addStatusLog(riskId, fromStatus, toStatus, operator, remark) {
  return run(
    'INSERT INTO status_logs (risk_id, from_status, to_status, operator, remark) VALUES (?, ?, ?, ?, ?)',
    [riskId, fromStatus, toStatus, operator, remark]
  );
}

module.exports = {
  db,
  initDatabase,
  calculateRiskScore,
  run,
  get,
  all,
  addStatusLog
};
