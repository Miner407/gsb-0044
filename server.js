const express = require('express');
const cors = require('cors');
const path = require('path');
const { initDatabase, calculateRiskScore, run, get, all, addStatusLog } = require('./db/database');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const RISK_STATUS_FLOW = {
  'identified': ['rectifying', 'closed'],
  'rectifying': ['reviewing', 'delayed'],
  'delayed': ['rectifying'],
  'reviewing': ['rectifying', 'closed'],
  'closed': []
};

function canTransition(from, to) {
  const allowed = RISK_STATUS_FLOW[from] || [];
  return allowed.includes(to);
}

app.get('/api/projects', async (req, res) => {
  try {
    const { owner } = req.query;
    let sql = 'SELECT * FROM projects WHERE 1=1';
    const params = [];
    
    if (owner) {
      sql += ' AND owner = ?';
      params.push(owner);
    }
    
    sql += ' ORDER BY created_at DESC';
    const projects = await all(sql, params);
    
    const result = [];
    for (const p of projects) {
      const stats = await get(`
        SELECT 
          COUNT(*) as total,
          SUM(CASE WHEN status = 'identified' THEN 1 ELSE 0 END) as identified,
          SUM(CASE WHEN status = 'rectifying' THEN 1 ELSE 0 END) as rectifying,
          SUM(CASE WHEN status = 'reviewing' THEN 1 ELSE 0 END) as reviewing,
          SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) as closed,
          SUM(CASE WHEN status = 'delayed' THEN 1 ELSE 0 END) as delayed
        FROM risks WHERE project_id = ?
      `, [p.id]);
      result.push({ ...p, ...stats });
    }
    
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/projects/:id', async (req, res) => {
  try {
    const project = await get('SELECT * FROM projects WHERE id = ?', [req.params.id]);
    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }
    res.json(project);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/projects', async (req, res) => {
  try {
    const { name, description, owner } = req.body;
    if (!name) {
      return res.status(400).json({ error: '项目名称不能为空' });
    }
    
    const result = await run(
      'INSERT INTO projects (name, description, owner) VALUES (?, ?, ?)',
      [name, description || '', owner || '']
    );
    
    const project = await get('SELECT * FROM projects WHERE id = ?', [result.lastID]);
    res.status(201).json(project);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/projects/:id', async (req, res) => {
  try {
    const existing = await get('SELECT * FROM projects WHERE id = ?', [req.params.id]);
    if (!existing) {
      return res.status(404).json({ error: '项目不存在' });
    }
    
    const { name, description, owner } = req.body;
    
    await run(
      `UPDATE projects 
       SET name = ?, description = ?, owner = ?, updated_at = datetime('now', 'localtime')
       WHERE id = ?`,
      [name || existing.name, description ?? existing.description, owner ?? existing.owner, req.params.id]
    );
    
    const project = await get('SELECT * FROM projects WHERE id = ?', [req.params.id]);
    res.json(project);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/projects/:id', async (req, res) => {
  try {
    const result = await run('DELETE FROM projects WHERE id = ?', [req.params.id]);
    if (result.changes === 0) {
      return res.status(404).json({ error: '项目不存在' });
    }
    res.json({ message: '删除成功' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/risks', async (req, res) => {
  try {
    const { project_id, owner, status, risk_color, overdue } = req.query;
    let sql = 'SELECT r.*, p.name as project_name FROM risks r LEFT JOIN projects p ON r.project_id = p.id WHERE 1=1';
    const params = [];
    
    if (project_id) {
      sql += ' AND r.project_id = ?';
      params.push(project_id);
    }
    if (owner) {
      sql += ' AND r.owner = ?';
      params.push(owner);
    }
    if (status) {
      sql += ' AND r.status = ?';
      params.push(status);
    }
    if (risk_color) {
      sql += ' AND r.risk_color = ?';
      params.push(risk_color);
    }
    
    sql += ' ORDER BY r.risk_score DESC, r.created_at DESC';
    
    let risks = await all(sql, params);
    
    if (overdue === 'true') {
      const now = new Date();
      risks = risks.filter(r => {
        if (!r.deadline || r.status === 'closed') return false;
        return new Date(r.deadline) < now;
      });
    }
    
    res.json(risks);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/risks/:id', async (req, res) => {
  try {
    const risk = await get(`
      SELECT r.*, p.name as project_name 
      FROM risks r 
      LEFT JOIN projects p ON r.project_id = p.id 
      WHERE r.id = ?
    `, [req.params.id]);
    
    if (!risk) {
      return res.status(404).json({ error: '风险不存在' });
    }
    
    const measures = await all('SELECT * FROM rectification_measures WHERE risk_id = ? ORDER BY created_at', [req.params.id]);
    const logs = await all('SELECT * FROM status_logs WHERE risk_id = ? ORDER BY created_at DESC', [req.params.id]);
    const delays = await all('SELECT * FROM delay_applications WHERE risk_id = ? ORDER BY created_at DESC', [req.params.id]);
    const reviews = await all('SELECT * FROM review_records WHERE risk_id = ? ORDER BY created_at DESC', [req.params.id]);
    
    res.json({ ...risk, measures, logs, delays, reviews });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/risks', async (req, res) => {
  try {
    const { project_id, title, description, impact_scope, probability, impact_level, owner, deadline } = req.body;
    
    if (!project_id || !title) {
      return res.status(400).json({ error: '项目ID和风险标题不能为空' });
    }
    
    const project = await get('SELECT * FROM projects WHERE id = ?', [project_id]);
    if (!project) {
      return res.status(404).json({ error: '项目不存在' });
    }
    
    const prob = Math.max(1, Math.min(5, probability || 1));
    const impact = Math.max(1, Math.min(5, impact_level || 1));
    const { score, color } = calculateRiskScore(prob, impact);
    
    const result = await run(
      `INSERT INTO risks (project_id, title, description, impact_scope, probability, impact_level, risk_score, risk_color, owner, status, deadline)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'identified', ?)`,
      [project_id, title, description || '', impact_scope || '', prob, impact, score, color, owner || '', deadline || null]
    );
    
    await addStatusLog(result.lastID, null, 'identified', owner || '', '风险登记');
    
    const risk = await get('SELECT * FROM risks WHERE id = ?', [result.lastID]);
    res.status(201).json(risk);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/risks/:id', async (req, res) => {
  try {
    const existing = await get('SELECT * FROM risks WHERE id = ?', [req.params.id]);
    if (!existing) {
      return res.status(404).json({ error: '风险不存在' });
    }
    
    const { title, description, impact_scope, probability, impact_level, owner, deadline } = req.body;
    
    const prob = probability !== undefined ? Math.max(1, Math.min(5, probability)) : existing.probability;
    const impact = impact_level !== undefined ? Math.max(1, Math.min(5, impact_level)) : existing.impact_level;
    const { score, color } = calculateRiskScore(prob, impact);
    
    await run(
      `UPDATE risks 
       SET title = ?, description = ?, impact_scope = ?, probability = ?, impact_level = ?,
           risk_score = ?, risk_color = ?, owner = ?, deadline = ?, updated_at = datetime('now', 'localtime')
       WHERE id = ?`,
      [
        title || existing.title,
        description ?? existing.description,
        impact_scope ?? existing.impact_scope,
        prob, impact, score, color,
        owner ?? existing.owner,
        deadline ?? existing.deadline,
        req.params.id
      ]
    );
    
    const risk = await get('SELECT * FROM risks WHERE id = ?', [req.params.id]);
    res.json(risk);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/risks/:id', async (req, res) => {
  try {
    const result = await run('DELETE FROM risks WHERE id = ?', [req.params.id]);
    if (result.changes === 0) {
      return res.status(404).json({ error: '风险不存在' });
    }
    res.json({ message: '删除成功' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/risks/:id/status', async (req, res) => {
  try {
    const { to_status, operator, remark } = req.body;
    
    const risk = await get('SELECT * FROM risks WHERE id = ?', [req.params.id]);
    if (!risk) {
      return res.status(404).json({ error: '风险不存在' });
    }
    
    if (!canTransition(risk.status, to_status)) {
      return res.status(400).json({ error: `不允许从 ${risk.status} 流转到 ${to_status}` });
    }
    
    await run(
      `UPDATE risks SET status = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`,
      [to_status, req.params.id]
    );
    
    await addStatusLog(req.params.id, risk.status, to_status, operator || '', remark || '');
    
    const updated = await get('SELECT * FROM risks WHERE id = ?', [req.params.id]);
    res.json(updated);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/risks/:id/measures', async (req, res) => {
  try {
    const measures = await all('SELECT * FROM rectification_measures WHERE risk_id = ? ORDER BY created_at', [req.params.id]);
    res.json(measures);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/risks/:id/measures', async (req, res) => {
  try {
    const { content, owner, deadline } = req.body;
    if (!content) {
      return res.status(400).json({ error: '整改措施内容不能为空' });
    }
    
    const risk = await get('SELECT * FROM risks WHERE id = ?', [req.params.id]);
    if (!risk) {
      return res.status(404).json({ error: '风险不存在' });
    }
    
    const result = await run(
      'INSERT INTO rectification_measures (risk_id, content, owner, deadline) VALUES (?, ?, ?, ?)',
      [req.params.id, content, owner || '', deadline || null]
    );
    
    const measure = await get('SELECT * FROM rectification_measures WHERE id = ?', [result.lastID]);
    res.status(201).json(measure);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/measures/:id', async (req, res) => {
  try {
    const existing = await get('SELECT * FROM rectification_measures WHERE id = ?', [req.params.id]);
    if (!existing) {
      return res.status(404).json({ error: '整改措施不存在' });
    }
    
    const { content, owner, deadline, status } = req.body;
    
    await run(
      `UPDATE rectification_measures 
       SET content = ?, owner = ?, deadline = ?, status = ?, updated_at = datetime('now', 'localtime')
       WHERE id = ?`,
      [
        content || existing.content,
        owner ?? existing.owner,
        deadline ?? existing.deadline,
        status || existing.status,
        req.params.id
      ]
    );
    
    const measure = await get('SELECT * FROM rectification_measures WHERE id = ?', [req.params.id]);
    res.json(measure);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/measures/:id', async (req, res) => {
  try {
    const result = await run('DELETE FROM rectification_measures WHERE id = ?', [req.params.id]);
    if (result.changes === 0) {
      return res.status(404).json({ error: '整改措施不存在' });
    }
    res.json({ message: '删除成功' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/risks/:id/delays', async (req, res) => {
  try {
    const delays = await all('SELECT * FROM delay_applications WHERE risk_id = ? ORDER BY created_at DESC', [req.params.id]);
    res.json(delays);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/risks/:id/delays', async (req, res) => {
  try {
    const { reason, new_deadline, applicant } = req.body;
    
    if (!reason || !new_deadline) {
      return res.status(400).json({ error: '延期原因和新截止日期不能为空' });
    }
    
    const risk = await get('SELECT * FROM risks WHERE id = ?', [req.params.id]);
    if (!risk) {
      return res.status(404).json({ error: '风险不存在' });
    }
    
    const result = await run(
      'INSERT INTO delay_applications (risk_id, reason, new_deadline, applicant, status) VALUES (?, ?, ?, ?, \'pending\')',
      [req.params.id, reason, new_deadline, applicant || '']
    );
    
    const delay = await get('SELECT * FROM delay_applications WHERE id = ?', [result.lastID]);
    res.status(201).json(delay);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/delays/:id/approve', async (req, res) => {
  try {
    const { approver, approve_remark } = req.body;
    
    const delay = await get('SELECT * FROM delay_applications WHERE id = ?', [req.params.id]);
    if (!delay) {
      return res.status(404).json({ error: '延期申请不存在' });
    }
    if (delay.status !== 'pending') {
      return res.status(400).json({ error: '申请已处理，不能重复审批' });
    }
    
    await run(
      `UPDATE delay_applications 
       SET status = 'approved', approver = ?, approve_remark = ?, updated_at = datetime('now', 'localtime')
       WHERE id = ?`,
      [approver || '', approve_remark || '', req.params.id]
    );
    
    await run(
      `UPDATE risks 
       SET deadline = ?, status = 'delayed', updated_at = datetime('now', 'localtime')
       WHERE id = ?`,
      [delay.new_deadline, delay.risk_id]
    );
    
    await addStatusLog(delay.risk_id, 'rectifying', 'delayed', approver || '', '延期审批通过');
    
    const updated = await get('SELECT * FROM delay_applications WHERE id = ?', [req.params.id]);
    res.json(updated);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/delays/:id/reject', async (req, res) => {
  try {
    const { approver, approve_remark } = req.body;
    
    const delay = await get('SELECT * FROM delay_applications WHERE id = ?', [req.params.id]);
    if (!delay) {
      return res.status(404).json({ error: '延期申请不存在' });
    }
    if (delay.status !== 'pending') {
      return res.status(400).json({ error: '申请已处理，不能重复审批' });
    }
    
    await run(
      `UPDATE delay_applications 
       SET status = 'rejected', approver = ?, approve_remark = ?, updated_at = datetime('now', 'localtime')
       WHERE id = ?`,
      [approver || '', approve_remark || '', req.params.id]
    );
    
    const updated = await get('SELECT * FROM delay_applications WHERE id = ?', [req.params.id]);
    res.json(updated);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/risks/:id/review', async (req, res) => {
  try {
    const { reviewer, result, remark } = req.body;
    
    if (!result || !['passed', 'returned'].includes(result)) {
      return res.status(400).json({ error: '复核结果必须是 passed 或 returned' });
    }
    
    const risk = await get('SELECT * FROM risks WHERE id = ?', [req.params.id]);
    if (!risk) {
      return res.status(404).json({ error: '风险不存在' });
    }
    
    if (risk.status !== 'reviewing') {
      return res.status(400).json({ error: '当前状态不是待复核，不能进行复核操作' });
    }
    
    await run(
      'INSERT INTO review_records (risk_id, reviewer, result, remark) VALUES (?, ?, ?, ?)',
      [req.params.id, reviewer || '', result, remark || '']
    );
    
    const newStatus = result === 'passed' ? 'closed' : 'rectifying';
    await run(
      `UPDATE risks SET status = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`,
      [newStatus, req.params.id]
    );
    
    await addStatusLog(req.params.id, 'reviewing', newStatus, reviewer || '', 
      result === 'passed' ? '复核通过' : '复核退回');
    
    const updated = await get('SELECT * FROM risks WHERE id = ?', [req.params.id]);
    res.json(updated);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/risks/:id/reviews', async (req, res) => {
  try {
    const reviews = await all('SELECT * FROM review_records WHERE risk_id = ? ORDER BY created_at DESC', [req.params.id]);
    res.json(reviews);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/statistics/dashboard', async (req, res) => {
  try {
    const totalRisksRow = await get('SELECT COUNT(*) as count FROM risks');
    const totalRisks = totalRisksRow.count;
    
    const totalProjectsRow = await get('SELECT COUNT(*) as count FROM projects');
    const totalProjects = totalProjectsRow.count;
    
    const statusStats = await all('SELECT status, COUNT(*) as count FROM risks GROUP BY status');
    
    const colorStats = await all(`
      SELECT risk_color as color, COUNT(*) as count 
      FROM risks 
      GROUP BY risk_color
      ORDER BY 
        CASE risk_color 
          WHEN 'red' THEN 1 
          WHEN 'orange' THEN 2 
          WHEN 'yellow' THEN 3 
          WHEN 'green' THEN 4 
        END
    `);
    
    const now = new Date().toISOString().slice(0, 10);
    const overdueRow = await get(`
      SELECT COUNT(*) as count 
      FROM risks 
      WHERE deadline IS NOT NULL 
        AND deadline < ? 
        AND status != 'closed'
    `, [now]);
    const overdueCount = overdueRow.count;
    
    const projectStats = await all(`
      SELECT p.id, p.name, p.owner,
        COUNT(r.id) as total_risks,
        SUM(CASE WHEN r.status = 'closed' THEN 1 ELSE 0 END) as closed_risks,
        SUM(CASE WHEN r.risk_color = 'red' THEN 1 ELSE 0 END) as red_risks,
        SUM(CASE WHEN r.risk_color = 'orange' THEN 1 ELSE 0 END) as orange_risks
      FROM projects p
      LEFT JOIN risks r ON p.id = r.project_id
      GROUP BY p.id
      ORDER BY total_risks DESC
    `);
    
    const ownerStats = await all(`
      SELECT owner,
        COUNT(*) as total,
        SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) as closed,
        SUM(CASE WHEN status != 'closed' THEN 1 ELSE 0 END) as active
      FROM risks
      WHERE owner IS NOT NULL AND owner != ''
      GROUP BY owner
      ORDER BY total DESC
    `);
    
    res.json({
      totalRisks,
      totalProjects,
      overdueCount,
      statusStats,
      colorStats,
      projectStats,
      ownerStats
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/risks/:id/logs', async (req, res) => {
  try {
    const logs = await all('SELECT * FROM status_logs WHERE risk_id = ? ORDER BY created_at DESC', [req.params.id]);
    res.json(logs);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

initDatabase().then(() => {
  app.listen(PORT, () => {
    console.log(`风险跟踪平台服务已启动: http://localhost:${PORT}`);
  });
}).catch(err => {
  console.error('数据库初始化失败:', err);
  process.exit(1);
});

module.exports = app;
