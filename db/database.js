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
          needs_escalation INTEGER NOT NULL DEFAULT 0,
          escalation_count INTEGER NOT NULL DEFAULT 0,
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
          missing_evidence_reason TEXT,
          created_at TEXT DEFAULT (datetime('now', 'localtime')),
          FOREIGN KEY (risk_id) REFERENCES risks(id) ON DELETE CASCADE
        )
      `);
      
      db.run(`
        CREATE TABLE IF NOT EXISTS escalation_records (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          risk_id INTEGER NOT NULL,
          escalation_reason TEXT NOT NULL,
          escalation_reason_detail TEXT,
          handler TEXT,
          created_at TEXT DEFAULT (datetime('now', 'localtime')),
          FOREIGN KEY (risk_id) REFERENCES risks(id) ON DELETE CASCADE
        )
      `);
      
      db.run(`
        CREATE TABLE IF NOT EXISTS evidence_records (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          risk_id INTEGER NOT NULL,
          measure_id INTEGER,
          evidence_type TEXT NOT NULL DEFAULT 'link',
          evidence_url TEXT,
          description TEXT,
          submitter TEXT,
          created_at TEXT DEFAULT (datetime('now', 'localtime')),
          FOREIGN KEY (risk_id) REFERENCES risks(id) ON DELETE CASCADE,
          FOREIGN KEY (measure_id) REFERENCES rectification_measures(id) ON DELETE SET NULL
        )
      `);
      
      db.run(`
        CREATE TABLE IF NOT EXISTS escalation_rules (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          rule_name TEXT NOT NULL,
          risk_colors TEXT,
          overdue_days INTEGER,
          delay_count INTEGER,
          enabled INTEGER NOT NULL DEFAULT 1,
          created_at TEXT DEFAULT (datetime('now', 'localtime'))
        )
      `, (err) => {
        if (err) reject(err);
        else {
          db.run(`INSERT OR IGNORE INTO escalation_rules (id, rule_name, risk_colors, overdue_days, delay_count) VALUES (1, '默认升级规则', 'red,orange', 7, 2)`, () => {
            console.log('数据库初始化完成');
            resolve();
          });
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

async function checkEscalationNeed(riskId) {
  const risk = await get('SELECT * FROM risks WHERE id = ?', [riskId]);
  if (!risk || risk.status === 'closed') return { needsEscalation: false };

  const rule = await get('SELECT * FROM escalation_rules WHERE enabled = 1 ORDER BY id LIMIT 1');
  if (!rule) return { needsEscalation: false };

  const reasons = [];
  const details = [];

  if (rule.risk_colors) {
    const colors = rule.risk_colors.split(',');
    if (colors.includes(risk.risk_color)) {
      reasons.push('risk_color');
      details.push(`风险颜色为${risk.risk_color === 'red' ? '红色' : '橙色'}高风险`);
    }
  }

  if (rule.overdue_days && risk.deadline && risk.status !== 'closed') {
    const now = new Date();
    const deadline = new Date(risk.deadline);
    const diffTime = now - deadline;
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    if (diffDays >= rule.overdue_days) {
      reasons.push('overdue');
      details.push(`已逾期${diffDays}天，超过阈值${rule.overdue_days}天`);
    }
  }

  if (rule.delay_count) {
    const delayCount = await get(
      'SELECT COUNT(*) as count FROM delay_applications WHERE risk_id = ? AND status = ?',
      [riskId, 'approved']
    );
    if (delayCount.count >= rule.delay_count) {
      reasons.push('delay_count');
      details.push(`已延期${delayCount.count}次，超过阈值${rule.delay_count}次`);
    }
  }

  return {
    needsEscalation: reasons.length > 0,
    reasons,
    reasonText: details.join('；'),
    rule
  };
}

async function createEscalationRecord(riskId, reason, reasonDetail, handler) {
  const result = await run(
    'INSERT INTO escalation_records (risk_id, escalation_reason, escalation_reason_detail, handler) VALUES (?, ?, ?, ?)',
    [riskId, reason, reasonDetail || '', handler || '']
  );
  
  await run(
    'UPDATE risks SET needs_escalation = 1, escalation_count = escalation_count + 1, updated_at = datetime(\'now\', \'localtime\') WHERE id = ?',
    [riskId]
  );
  
  return result;
}

function addDays(dateStr, days) {
  const date = new Date(dateStr);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

module.exports = {
  db,
  initDatabase,
  calculateRiskScore,
  run,
  get,
  all,
  addStatusLog,
  checkEscalationNeed,
  createEscalationRecord,
  addDays
};
