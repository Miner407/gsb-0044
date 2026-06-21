const API_BASE = '/api';

let currentPage = 'dashboard';
let currentProjectId = null;
let currentFilter = {};

function apiRequest(url, options = {}) {
  return fetch(API_BASE + url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined
  }).then(res => {
    if (!res.ok) {
      return res.json().then(err => { throw new Error(err.error || '请求失败'); });
    }
    return res.json();
  });
}

function showModal(title, bodyHtml, footerHtml) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = bodyHtml;
  document.getElementById('modal-footer').innerHTML = footerHtml;
  document.getElementById('modal').classList.add('show');
}

function closeModal() {
  document.getElementById('modal').classList.remove('show');
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text || '';
  return div.innerHTML;
}

function formatDate(dateStr) {
  if (!dateStr) return '-';
  return dateStr.replace('T', ' ').slice(0, 16);
}

function getRiskColorLabel(color) {
  const labels = { green: '低风险', yellow: '中风险', orange: '较高风险', red: '高风险' };
  return labels[color] || color;
}

function getStatusLabel(status) {
  const labels = {
    identified: '已识别',
    rectifying: '整改中',
    reviewing: '待复核',
    closed: '已关闭',
    delayed: '已延期'
  };
  return labels[status] || status;
}

function isOverdue(deadline, status) {
  if (!deadline || status === 'closed') return false;
  return new Date(deadline) < new Date();
}

function updatePageHeader(title, showAddRisk = false, showAddProject = false) {
  document.getElementById('page-title').textContent = title;
  document.getElementById('add-risk-btn').style.display = showAddRisk ? 'inline-flex' : 'none';
  document.getElementById('add-project-btn').style.display = showAddProject ? 'inline-flex' : 'none';
}

function navigate(page) {
  currentPage = page;
  currentFilter = {};
  
  document.querySelectorAll('.nav-item').forEach(item => {
    item.classList.toggle('active', item.dataset.page === page);
  });
  
  switch(page) {
    case 'dashboard':
      updatePageHeader('统计看板');
      renderDashboard();
      break;
    case 'projects':
      updatePageHeader('项目管理', false, true);
      renderProjects();
      break;
    case 'risk-matrix':
      updatePageHeader('风险矩阵', true);
      renderRiskMatrix();
      break;
    case 'overdue':
      updatePageHeader('逾期整改列表');
      renderOverdue();
      break;
    case 'workbench':
      updatePageHeader('责任人工作台');
      renderWorkbench();
      break;
    case 'reviews':
      updatePageHeader('复核记录');
      renderReviews();
      break;
  }
}

async function renderDashboard() {
  const content = document.getElementById('page-content');
  content.innerHTML = '<div class="empty-state"><div class="empty-icon">⏳</div><p>加载中...</p></div>';
  
  try {
    const data = await apiRequest('/statistics/dashboard');
    
    let statusHtml = '';
    const statusLabels = { identified: '已识别', rectifying: '整改中', reviewing: '待复核', closed: '已关闭', delayed: '已延期' };
    data.statusStats.forEach(s => {
      const maxCount = Math.max(...data.statusStats.map(x => x.count), 1);
      const height = (s.count / maxCount) * 200;
      statusHtml += `
        <div class="bar-chart">
          <div class="bar" style="height: ${Math.max(height, 4)}px;"></div>
          <div class="bar-value">${s.count}</div>
          <div class="bar-label">${statusLabels[s.status] || s.status}</div>
        </div>
      `;
    });
    
    let colorHtml = '';
    data.colorStats.forEach(c => {
      colorHtml += `
        <div class="bar-chart">
          <div class="bar" style="height: ${c.count * 20 + 10}px; background: ${c.color === 'green' ? '#67c23a' : c.color === 'yellow' ? '#e6a23c' : c.color === 'orange' ? '#ff8c00' : '#f56c6c'};"></div>
          <div class="bar-value">${c.count}</div>
          <div class="bar-label">${getRiskColorLabel(c.color)}</div>
        </div>
      `;
    });
    
    let projectTableHtml = '<table><thead><tr><th>项目名称</th><th>负责人</th><th>风险总数</th><th>已关闭</th><th>红色</th><th>橙色</th></tr></thead><tbody>';
    data.projectStats.forEach(p => {
      projectTableHtml += `
        <tr>
          <td><a href="#" onclick="viewProjectRisks(${p.id}); return false;">${escapeHtml(p.name)}</a></td>
          <td>${escapeHtml(p.owner) || '-'}</td>
          <td>${p.total_risks}</td>
          <td>${p.closed_risks || 0}</td>
          <td><span class="risk-badge red" style="${p.red_risks ? '' : 'opacity:0.3;'}">${p.red_risks || 0}</span></td>
          <td><span class="risk-badge orange" style="${p.orange_risks ? '' : 'opacity:0.3;'}">${p.orange_risks || 0}</span></td>
        </tr>
      `;
    });
    projectTableHtml += '</tbody></table>';
    
    let ownerTableHtml = '<table><thead><tr><th>责任人</th><th>总风险</th><th>进行中</th><th>已关闭</th></tr></thead><tbody>';
    data.ownerStats.forEach(o => {
      ownerTableHtml += `
        <tr>
          <td>${escapeHtml(o.owner)}</td>
          <td>${o.total}</td>
          <td>${o.active || 0}</td>
          <td>${o.closed || 0}</td>
        </tr>
      `;
    });
    ownerTableHtml += '</tbody></table>';
    
    content.innerHTML = `
      <div class="stat-cards">
        <div class="stat-card">
          <div class="stat-icon blue">📊</div>
          <div class="stat-info">
            <div class="stat-value">${data.totalProjects}</div>
            <div class="stat-label">项目总数</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon green">⚠️</div>
          <div class="stat-info">
            <div class="stat-value">${data.totalRisks}</div>
            <div class="stat-label">风险总数</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon orange">⏰</div>
          <div class="stat-info">
            <div class="stat-value">${data.overdueCount}</div>
            <div class="stat-label">逾期整改</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon red">🔴</div>
          <div class="stat-info">
            <div class="stat-value">${data.colorStats.find(c => c.color === 'red')?.count || 0}</div>
            <div class="stat-label">高风险</div>
          </div>
        </div>
      </div>
      
      <div class="card">
        <div class="card-header">
          <span class="card-title">风险状态分布</span>
        </div>
        <div class="chart-container">${statusHtml || '<div class="empty-state">暂无数据</div>'}</div>
      </div>
      
      <div class="card">
        <div class="card-header">
          <span class="card-title">风险等级分布</span>
        </div>
        <div class="chart-container">${colorHtml || '<div class="empty-state">暂无数据</div>'}</div>
      </div>
      
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 24px;">
        <div class="card">
          <div class="card-header">
            <span class="card-title">项目风险统计</span>
          </div>
          ${data.projectStats.length ? projectTableHtml : '<div class="empty-state">暂无项目</div>'}
        </div>
        <div class="card">
          <div class="card-header">
            <span class="card-title">责任人统计</span>
          </div>
          ${data.ownerStats.length ? ownerTableHtml : '<div class="empty-state">暂无数据</div>'}
        </div>
      </div>
    `;
  } catch (e) {
    content.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><p>加载失败: ${e.message}</p></div>`;
  }
}

async function renderProjects() {
  const content = document.getElementById('page-content');
  content.innerHTML = '<div class="empty-state"><div class="empty-icon">⏳</div><p>加载中...</p></div>';
  
  try {
    const projects = await apiRequest('/projects');
    
    if (projects.length === 0) {
      content.innerHTML = '<div class="empty-state"><div class="empty-icon">📁</div><p>暂无项目，点击"新增项目"开始</p></div>';
      return;
    }
    
    let html = '';
    projects.forEach(p => {
      html += `
        <div class="project-item" onclick="viewProjectRisks(${p.id})">
          <div class="project-item-header">
            <span class="project-item-title">${escapeHtml(p.name)}</span>
            <div>
              <button class="btn btn-sm btn-primary" onclick="event.stopPropagation(); editProject(${p.id})">编辑</button>
              <button class="btn btn-sm btn-danger" onclick="event.stopPropagation(); deleteProject(${p.id})">删除</button>
            </div>
          </div>
          <div class="project-item-stats">
            <span>负责人: <strong>${escapeHtml(p.owner) || '-'}</strong></span>
            <span>风险总数: <strong>${p.total || 0}</strong></span>
            <span>已识别: <strong>${p.identified || 0}</strong></span>
            <span>整改中: <strong>${p.rectifying || 0}</strong></span>
            <span>已关闭: <strong>${p.closed || 0}</strong></span>
            <span>已延期: <strong>${p.delayed || 0}</strong></span>
          </div>
          ${p.description ? `<div style="margin-top: 8px; font-size: 13px; color: #909399;">${escapeHtml(p.description)}</div>` : ''}
        </div>
      `;
    });
    
    content.innerHTML = html;
  } catch (e) {
    content.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><p>加载失败: ${e.message}</p></div>`;
  }
}

function viewProjectRisks(projectId) {
  currentProjectId = projectId;
  currentFilter = { project_id: projectId };
  navigate('risk-matrix');
}

async function addProject() {
  const bodyHtml = `
    <div class="form-group">
      <label><span class="required">*</span>项目名称</label>
      <input type="text" id="proj-name" placeholder="请输入项目名称">
    </div>
    <div class="form-group">
      <label>项目负责人</label>
      <input type="text" id="proj-owner" placeholder="请输入负责人">
    </div>
    <div class="form-group">
      <label>项目描述</label>
      <textarea id="proj-desc" placeholder="请输入项目描述"></textarea>
    </div>
  `;
  
  const footerHtml = `
    <button class="btn btn-info" onclick="closeModal()">取消</button>
    <button class="btn btn-primary" onclick="submitProject()">确定</button>
  `;
  
  showModal('新增项目', bodyHtml, footerHtml);
  window.editProjectId = null;
}

async function editProject(id) {
  try {
    const project = await apiRequest('/projects/' + id);
    window.editProjectId = id;
    
    const bodyHtml = `
      <div class="form-group">
        <label><span class="required">*</span>项目名称</label>
        <input type="text" id="proj-name" value="${escapeHtml(project.name)}">
      </div>
      <div class="form-group">
        <label>项目负责人</label>
        <input type="text" id="proj-owner" value="${escapeHtml(project.owner || '')}">
      </div>
      <div class="form-group">
        <label>项目描述</label>
        <textarea id="proj-desc">${escapeHtml(project.description || '')}</textarea>
      </div>
    `;
    
    const footerHtml = `
      <button class="btn btn-info" onclick="closeModal()">取消</button>
      <button class="btn btn-primary" onclick="submitProject()">保存</button>
    `;
    
    showModal('编辑项目', bodyHtml, footerHtml);
  } catch (e) {
    alert(e.message);
  }
}

async function submitProject() {
  const name = document.getElementById('proj-name').value.trim();
  const owner = document.getElementById('proj-owner').value.trim();
  const description = document.getElementById('proj-desc').value.trim();
  
  if (!name) {
    alert('请输入项目名称');
    return;
  }
  
  try {
    if (window.editProjectId) {
      await apiRequest('/projects/' + window.editProjectId, {
        method: 'PUT',
        body: { name, owner, description }
      });
    } else {
      await apiRequest('/projects', {
        method: 'POST',
        body: { name, owner, description }
      });
    }
    closeModal();
    renderProjects();
  } catch (e) {
    alert(e.message);
  }
}

async function deleteProject(id) {
  if (!confirm('确定要删除此项目吗？相关风险数据也会被删除。')) return;
  
  try {
    await apiRequest('/projects/' + id, { method: 'DELETE' });
    renderProjects();
  } catch (e) {
    alert(e.message);
  }
}

async function renderRiskMatrix() {
  const content = document.getElementById('page-content');
  
  try {
    const [projects, risks] = await Promise.all([
      apiRequest('/projects'),
      apiRequest('/risks' + (currentProjectId ? `?project_id=${currentProjectId}` : ''))
    ]);
    
    const matrixData = {};
    for (let p = 1; p <= 5; p++) {
      matrixData[p] = {};
      for (let i = 1; i <= 5; i++) {
        matrixData[p][i] = [];
      }
    }
    
    risks.forEach(r => {
      if (matrixData[r.probability] && matrixData[r.probability][r.impact_level]) {
        matrixData[r.probability][r.impact_level].push(r);
      }
    });
    
    function getCellColor(score) {
      if (score <= 3) return 'green';
      if (score <= 8) return 'yellow';
      if (score <= 15) return 'orange';
      return 'red';
    }
    
    let matrixHtml = '<div class="risk-matrix">';
    matrixHtml += '<div class="matrix-header"></div>';
    for (let i = 1; i <= 5; i++) {
      matrixHtml += `<div class="matrix-header">影响 ${i}</div>`;
    }
    
    for (let p = 5; p >= 1; p--) {
      matrixHtml += `<div class="matrix-label">概率 ${p}</div>`;
      for (let i = 1; i <= 5; i++) {
        const count = matrixData[p][i].length;
        const score = p * i;
        const color = getCellColor(score);
        matrixHtml += `
          <div class="matrix-cell ${color}" onclick="showMatrixRisks(${p}, ${i})" title="风险分值: ${score}">
            ${score}
            <span class="cell-count">${count}</span>
          </div>
        `;
      }
    }
    matrixHtml += '</div>';
    
    const filterHtml = `
      <div class="filter-bar">
        <div class="filter-item">
          <label>项目:</label>
          <select id="filter-project" onchange="filterRisks()">
            <option value="">全部项目</option>
            ${projects.map(p => `<option value="${p.id}" ${currentProjectId == p.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}
          </select>
        </div>
        <div class="filter-item">
          <label>状态:</label>
          <select id="filter-status" onchange="filterRisks()">
            <option value="">全部状态</option>
            <option value="identified">已识别</option>
            <option value="rectifying">整改中</option>
            <option value="reviewing">待复核</option>
            <option value="closed">已关闭</option>
            <option value="delayed">已延期</option>
          </select>
        </div>
        <div class="filter-item">
          <label>风险等级:</label>
          <select id="filter-color" onchange="filterRisks()">
            <option value="">全部等级</option>
            <option value="red">高风险</option>
            <option value="orange">较高风险</option>
            <option value="yellow">中风险</option>
            <option value="green">低风险</option>
          </select>
        </div>
        <div class="filter-item">
          <label>责任人:</label>
          <input type="text" id="filter-owner" placeholder="输入责任人" onkeyup="if(event.key==='Enter')filterRisks()">
        </div>
      </div>
    `;
    
    let listHtml = '';
    if (risks.length === 0) {
      listHtml = '<div class="empty-state"><div class="empty-icon">⚠️</div><p>暂无风险项</p></div>';
    } else {
      listHtml = renderRiskCardList(risks);
    }
    
    content.innerHTML = filterHtml + matrixHtml + '<div class="card"><div class="card-header"><span class="card-title">风险列表</span></div>' + listHtml + '</div>';
  } catch (e) {
    content.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><p>加载失败: ${e.message}</p></div>`;
  }
}

function filterRisks() {
  const projectId = document.getElementById('filter-project').value;
  const status = document.getElementById('filter-status').value;
  const color = document.getElementById('filter-color').value;
  const owner = document.getElementById('filter-owner').value.trim();
  
  currentFilter = {};
  if (projectId) currentFilter.project_id = projectId;
  if (status) currentFilter.status = status;
  if (color) currentFilter.risk_color = color;
  if (owner) currentFilter.owner = owner;
  
  currentProjectId = projectId || null;
  renderRiskMatrix();
}

function showMatrixRisks(prob, impact) {
  currentFilter = {
    ...currentFilter,
    probability: prob,
    impact_level: impact
  };
  renderRiskMatrix();
}

function renderRiskCardList(risks) {
  if (risks.length === 0) {
    return '<div class="empty-state"><p>暂无数据</p></div>';
  }
  
  let html = '<div class="risks-grid">';
  risks.forEach(r => {
    const overdue = isOverdue(r.deadline, r.status);
    html += `
      <div class="risk-card ${r.risk_color}">
        <div class="risk-card-header">
          <div class="risk-card-title">${escapeHtml(r.title)}</div>
          <span class="risk-badge ${r.risk_color}">${r.risk_score}分</span>
        </div>
        <div class="risk-card-meta">
          <span>项目: ${escapeHtml(r.project_name || '-')}</span>
          <span>责任人: ${escapeHtml(r.owner) || '-'}</span>
        </div>
        <div class="risk-card-meta">
          <span class="status-badge ${r.status}">${getStatusLabel(r.status)}</span>
          ${overdue ? '<span class="overdue-warning">⏰ 已逾期</span>' : ''}
        </div>
        <div class="risk-card-meta">
          <span>概率: ${r.probability}</span>
          <span>影响: ${r.impact_level}</span>
          <span>截止: ${formatDate(r.deadline)}</span>
        </div>
        <div class="risk-card-actions">
          <button class="btn btn-sm btn-primary" onclick="viewRiskDetail(${r.id})">查看</button>
          <button class="btn btn-sm btn-warning" onclick="editRisk(${r.id})">编辑</button>
        </div>
      </div>
    `;
  });
  html += '</div>';
  return html;
}

async function addRisk() {
  try {
    const projects = await apiRequest('/projects');
    if (projects.length === 0) {
      alert('请先创建项目');
      return;
    }
    
    const bodyHtml = `
      <div class="form-group">
        <label><span class="required">*</span>所属项目</label>
        <select id="risk-project">
          ${projects.map(p => `<option value="${p.id}" ${currentProjectId == p.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label><span class="required">*</span>风险标题</label>
        <input type="text" id="risk-title" placeholder="请输入风险标题">
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>发生概率 (1-5)</label>
          <select id="risk-prob">
            ${[1,2,3,4,5].map(v => `<option value="${v}">${v}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>影响等级 (1-5)</label>
          <select id="risk-impact">
            ${[1,2,3,4,5].map(v => `<option value="${v}">${v}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-group">
        <label>影响范围</label>
        <input type="text" id="risk-scope" placeholder="请输入影响范围">
      </div>
      <div class="form-group">
        <label>责任人</label>
        <input type="text" id="risk-owner" placeholder="请输入责任人">
      </div>
      <div class="form-group">
        <label>截止日期</label>
        <input type="date" id="risk-deadline">
      </div>
      <div class="form-group">
        <label>风险描述</label>
        <textarea id="risk-desc" placeholder="请输入风险描述"></textarea>
      </div>
    `;
    
    const footerHtml = `
      <button class="btn btn-info" onclick="closeModal()">取消</button>
      <button class="btn btn-primary" onclick="submitRisk()">确定</button>
    `;
    
    showModal('新增风险', bodyHtml, footerHtml);
    window.editRiskId = null;
  } catch (e) {
    alert(e.message);
  }
}

async function editRisk(id) {
  try {
    const [risk, projects] = await Promise.all([
      apiRequest('/risks/' + id),
      apiRequest('/projects')
    ]);
    
    window.editRiskId = id;
    
    const deadline = risk.deadline ? risk.deadline.slice(0, 10) : '';
    
    const bodyHtml = `
      <div class="form-group">
        <label><span class="required">*</span>所属项目</label>
        <select id="risk-project">
          ${projects.map(p => `<option value="${p.id}" ${risk.project_id == p.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group">
        <label><span class="required">*</span>风险标题</label>
        <input type="text" id="risk-title" value="${escapeHtml(risk.title)}">
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>发生概率 (1-5)</label>
          <select id="risk-prob">
            ${[1,2,3,4,5].map(v => `<option value="${v}" ${risk.probability == v ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>影响等级 (1-5)</label>
          <select id="risk-impact">
            ${[1,2,3,4,5].map(v => `<option value="${v}" ${risk.impact_level == v ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-group">
        <label>影响范围</label>
        <input type="text" id="risk-scope" value="${escapeHtml(risk.impact_scope || '')}">
      </div>
      <div class="form-group">
        <label>责任人</label>
        <input type="text" id="risk-owner" value="${escapeHtml(risk.owner || '')}">
      </div>
      <div class="form-group">
        <label>截止日期</label>
        <input type="date" id="risk-deadline" value="${deadline}">
      </div>
      <div class="form-group">
        <label>风险描述</label>
        <textarea id="risk-desc">${escapeHtml(risk.description || '')}</textarea>
      </div>
    `;
    
    const footerHtml = `
      <button class="btn btn-info" onclick="closeModal()">取消</button>
      <button class="btn btn-primary" onclick="submitRisk()">保存</button>
    `;
    
    showModal('编辑风险', bodyHtml, footerHtml);
  } catch (e) {
    alert(e.message);
  }
}

async function submitRisk() {
  const project_id = document.getElementById('risk-project').value;
  const title = document.getElementById('risk-title').value.trim();
  const probability = parseInt(document.getElementById('risk-prob').value);
  const impact_level = parseInt(document.getElementById('risk-impact').value);
  const impact_scope = document.getElementById('risk-scope').value.trim();
  const owner = document.getElementById('risk-owner').value.trim();
  const deadline = document.getElementById('risk-deadline').value;
  const description = document.getElementById('risk-desc').value.trim();
  
  if (!title) {
    alert('请输入风险标题');
    return;
  }
  
  const body = { project_id, title, probability, impact_level, impact_scope, owner, description };
  if (deadline) body.deadline = deadline;
  
  try {
    if (window.editRiskId) {
      await apiRequest('/risks/' + window.editRiskId, { method: 'PUT', body });
    } else {
      await apiRequest('/risks', { method: 'POST', body });
    }
    closeModal();
    renderRiskMatrix();
  } catch (e) {
    alert(e.message);
  }
}

async function viewRiskDetail(id) {
  try {
    const risk = await apiRequest('/risks/' + id);
    
    const measuresHtml = risk.measures.length ? risk.measures.map(m => `
      <div class="measure-item">
        <div class="measure-item-header">
          <span class="status-badge ${m.status}">${m.status === 'pending' ? '待实施' : m.status === 'doing' ? '实施中' : '已完成'}</span>
          <button class="btn btn-sm btn-text" onclick="deleteMeasure(${m.id})">删除</button>
        </div>
        <div class="measure-item-content">${escapeHtml(m.content)}</div>
        <div class="measure-item-meta">
          <span>责任人: ${escapeHtml(m.owner) || '-'}</span>
          <span>截止: ${formatDate(m.deadline)}</span>
        </div>
      </div>
    `).join('') : '<div style="color: #909399; font-size: 13px;">暂无整改措施</div>';
    
    const logsHtml = risk.logs.length ? risk.logs.map(l => `
      <div class="timeline-item">
        <div class="timeline-time">${formatDate(l.created_at)}</div>
        <div class="timeline-content">
          <strong>${escapeHtml(l.operator || '系统')}</strong> 
          从 <span class="status-badge ${l.from_status || ''}">${l.from_status ? getStatusLabel(l.from_status) : '-'}</span> 
          到 <span class="status-badge ${l.to_status}">${getStatusLabel(l.to_status)}</span>
          ${l.remark ? `<br><span style="color:#909399;">${escapeHtml(l.remark)}</span>` : ''}
        </div>
      </div>
    `).join('') : '<div style="color: #909399; font-size: 13px;">暂无状态记录</div>';
    
    const delaysHtml = risk.delays.length ? risk.delays.map(d => `
      <div class="timeline-item">
        <div class="timeline-time">${formatDate(d.created_at)}</div>
        <div class="timeline-content">
          <span class="status-badge ${d.status}">${d.status === 'pending' ? '待审批' : d.status === 'approved' ? '已通过' : '已拒绝'}</span>
          <strong>${escapeHtml(d.applicant || '申请人')}</strong> 申请延期
          <br>原因: ${escapeHtml(d.reason)}
          <br>新截止日期: ${formatDate(d.new_deadline)}
          ${d.approver ? `<br>审批人: ${escapeHtml(d.approver)}` : ''}
          ${d.approve_remark ? `<br>审批意见: ${escapeHtml(d.approve_remark)}` : ''}
        </div>
      </div>
    `).join('') : '<div style="color: #909399; font-size: 13px;">暂无延期申请</div>';
    
    const reviewsHtml = risk.reviews.length ? risk.reviews.map(r => `
      <div class="timeline-item">
        <div class="timeline-time">${formatDate(r.created_at)}</div>
        <div class="timeline-content">
          <span class="status-badge ${r.result === 'passed' ? 'reviewing' : 'delayed'}">${r.result === 'passed' ? '复核通过' : '复核退回'}</span>
          <strong>${escapeHtml(r.reviewer || '复核人')}</strong>
          ${r.remark ? `<br>意见: ${escapeHtml(r.remark)}` : ''}
        </div>
      </div>
    `).join('') : '<div style="color: #909399; font-size: 13px;">暂无复核记录</div>';
    
    let actionButtons = '';
    if (risk.status === 'identified') {
      actionButtons += '<button class="btn btn-primary" onclick="changeStatus(' + risk.id + ', \'rectifying\')">开始整改</button>';
      actionButtons += '<button class="btn btn-success" onclick="changeStatus(' + risk.id + ', \'closed\')">直接关闭</button>';
    }
    if (risk.status === 'rectifying') {
      actionButtons += '<button class="btn btn-success" onclick="changeStatus(' + risk.id + ', \'reviewing\')">提交复核</button>';
      actionButtons += '<button class="btn btn-warning" onclick="showDelayForm(' + risk.id + ')">申请延期</button>';
    }
    if (risk.status === 'delayed') {
      actionButtons += '<button class="btn btn-primary" onclick="changeStatus(' + risk.id + ', \'rectifying\')">恢复整改</button>';
    }
    if (risk.status === 'reviewing') {
      actionButtons += '<button class="btn btn-success" onclick="showReviewForm(' + risk.id + ', \'passed\')">复核通过</button>';
      actionButtons += '<button class="btn btn-danger" onclick="showReviewForm(' + risk.id + ', \'returned\')">复核退回</button>';
    }
    actionButtons += '<button class="btn btn-danger" onclick="deleteRisk(' + risk.id + ')">删除</button>';
    actionButtons += '<button class="btn btn-info" onclick="closeModal()">关闭</button>';
    
    const bodyHtml = `
      <div class="detail-section">
        <h4>基本信息</h4>
        <div class="detail-row"><span class="detail-label">风险标题</span><span class="detail-value">${escapeHtml(risk.title)}</span></div>
        <div class="detail-row"><span class="detail-label">所属项目</span><span class="detail-value">${escapeHtml(risk.project_name || '-')}</span></div>
        <div class="detail-row"><span class="detail-label">风险等级</span><span class="detail-value"><span class="risk-badge ${risk.risk_color}">${risk.risk_score}分 - ${getRiskColorLabel(risk.risk_color)}</span></span></div>
        <div class="detail-row"><span class="detail-label">状态</span><span class="detail-value"><span class="status-badge ${risk.status}">${getStatusLabel(risk.status)}</span></span></div>
        <div class="detail-row"><span class="detail-label">发生概率</span><span class="detail-value">${risk.probability}</span></div>
        <div class="detail-row"><span class="detail-label">影响等级</span><span class="detail-value">${risk.impact_level}</span></div>
        <div class="detail-row"><span class="detail-label">影响范围</span><span class="detail-value">${escapeHtml(risk.impact_scope) || '-'}</span></div>
        <div class="detail-row"><span class="detail-label">责任人</span><span class="detail-value">${escapeHtml(risk.owner) || '-'}</span></div>
        <div class="detail-row"><span class="detail-label">截止日期</span><span class="detail-value">${isOverdue(risk.deadline, risk.status) ? '<span class="overdue-warning">' + formatDate(risk.deadline) + ' (已逾期)</span>' : formatDate(risk.deadline)}</span></div>
        <div class="detail-row"><span class="detail-label">风险描述</span><span class="detail-value">${escapeHtml(risk.description) || '-'}</span></div>
      </div>
      
      <div class="detail-section">
        <h4>整改措施 <button class="btn btn-sm btn-primary" onclick="showAddMeasure(${risk.id})">+ 添加</button></h4>
        ${measuresHtml}
      </div>
      
      <div class="detail-section">
        <h4>状态变更记录</h4>
        <div class="timeline">${logsHtml}</div>
      </div>
      
      <div class="detail-section">
        <h4>延期申请记录</h4>
        <div class="timeline">${delaysHtml}</div>
      </div>
      
      <div class="detail-section">
        <h4>复核记录</h4>
        <div class="timeline">${reviewsHtml}</div>
      </div>
    `;
    
    showModal('风险详情', bodyHtml, actionButtons);
    window.currentRiskId = id;
  } catch (e) {
    alert(e.message);
  }
}

async function changeStatus(riskId, toStatus) {
  if (!confirm(`确定要将状态变更为"${getStatusLabel(toStatus)}"吗？`)) return;
  
  try {
    await apiRequest('/risks/' + riskId + '/status', {
      method: 'POST',
      body: { to_status: toStatus, operator: '当前用户', remark: '状态变更' }
    });
    viewRiskDetail(riskId);
    setTimeout(() => {
      if (currentPage === 'risk-matrix') renderRiskMatrix();
      else if (currentPage === 'overdue') renderOverdue();
      else if (currentPage === 'workbench') renderWorkbench();
      else if (currentPage === 'reviews') renderReviews();
      else if (currentPage === 'dashboard') renderDashboard();
    }, 100);
  } catch (e) {
    alert(e.message);
  }
}

function showDelayForm(riskId) {
  const bodyHtml = `
    <div class="form-group">
      <label><span class="required">*</span>延期原因</label>
      <textarea id="delay-reason" placeholder="请输入延期原因"></textarea>
    </div>
    <div class="form-group">
      <label><span class="required">*</span>新截止日期</label>
      <input type="date" id="delay-deadline">
    </div>
    <div class="form-group">
      <label>申请人</label>
      <input type="text" id="delay-applicant" placeholder="请输入申请人">
    </div>
  `;
  
  const footerHtml = `
    <button class="btn btn-info" onclick="viewRiskDetail(${riskId})">返回</button>
    <button class="btn btn-primary" onclick="submitDelay(${riskId})">提交申请</button>
  `;
  
  showModal('延期申请', bodyHtml, footerHtml);
}

async function submitDelay(riskId) {
  const reason = document.getElementById('delay-reason').value.trim();
  const new_deadline = document.getElementById('delay-deadline').value;
  const applicant = document.getElementById('delay-applicant').value.trim();
  
  if (!reason || !new_deadline) {
    alert('请填写完整的延期信息');
    return;
  }
  
  try {
    await apiRequest('/risks/' + riskId + '/delays', {
      method: 'POST',
      body: { reason, new_deadline, applicant }
    });
    alert('申请已提交');
    viewRiskDetail(riskId);
  } catch (e) {
    alert(e.message);
  }
}

function showReviewForm(riskId, result) {
  const title = result === 'passed' ? '复核通过' : '复核退回';
  
  const bodyHtml = `
    <div class="form-group">
      <label>复核人</label>
      <input type="text" id="review-reviewer" placeholder="请输入复核人">
    </div>
    <div class="form-group">
      <label>复核意见</label>
      <textarea id="review-remark" placeholder="请输入复核意见"></textarea>
    </div>
  `;
  
  const footerHtml = `
    <button class="btn btn-info" onclick="viewRiskDetail(${riskId})">返回</button>
    <button class="btn ${result === 'passed' ? 'btn-success' : 'btn-danger'}" onclick="submitReview(${riskId}, '${result}')">确认${title}</button>
  `;
  
  showModal(title, bodyHtml, footerHtml);
}

async function submitReview(riskId, result) {
  const reviewer = document.getElementById('review-reviewer').value.trim();
  const remark = document.getElementById('review-remark').value.trim();
  
  try {
    await apiRequest('/risks/' + riskId + '/review', {
      method: 'POST',
      body: { reviewer, result, remark }
    });
    alert('复核完成');
    viewRiskDetail(riskId);
    setTimeout(() => {
      if (currentPage === 'risk-matrix') renderRiskMatrix();
      else if (currentPage === 'overdue') renderOverdue();
      else if (currentPage === 'workbench') renderWorkbench();
      else if (currentPage === 'reviews') renderReviews();
      else if (currentPage === 'dashboard') renderDashboard();
    }, 100);
  } catch (e) {
    alert(e.message);
  }
}

function showAddMeasure(riskId) {
  const bodyHtml = `
    <div class="form-group">
      <label><span class="required">*</span>整改措施内容</label>
      <textarea id="measure-content" placeholder="请输入整改措施"></textarea>
    </div>
    <div class="form-group">
      <label>责任人</label>
      <input type="text" id="measure-owner" placeholder="请输入责任人">
    </div>
    <div class="form-group">
      <label>截止日期</label>
      <input type="date" id="measure-deadline">
    </div>
  `;
  
  const footerHtml = `
    <button class="btn btn-info" onclick="viewRiskDetail(${riskId})">返回</button>
    <button class="btn btn-primary" onclick="submitMeasure(${riskId})">添加</button>
  `;
  
  showModal('添加整改措施', bodyHtml, footerHtml);
}

async function submitMeasure(riskId) {
  const content = document.getElementById('measure-content').value.trim();
  const owner = document.getElementById('measure-owner').value.trim();
  const deadline = document.getElementById('measure-deadline').value;
  
  if (!content) {
    alert('请输入整改措施内容');
    return;
  }
  
  try {
    await apiRequest('/risks/' + riskId + '/measures', {
      method: 'POST',
      body: { content, owner, deadline }
    });
    viewRiskDetail(riskId);
  } catch (e) {
    alert(e.message);
  }
}

async function deleteMeasure(id) {
  if (!confirm('确定删除此整改措施？')) return;
  
  try {
    await apiRequest('/measures/' + id, { method: 'DELETE' });
    viewRiskDetail(window.currentRiskId);
  } catch (e) {
    alert(e.message);
  }
}

async function deleteRisk(id) {
  if (!confirm('确定删除此风险？相关数据将被全部删除。')) return;
  
  try {
    await apiRequest('/risks/' + id, { method: 'DELETE' });
    closeModal();
    if (currentPage === 'risk-matrix') renderRiskMatrix();
    else if (currentPage === 'overdue') renderOverdue();
    else if (currentPage === 'workbench') renderWorkbench();
    else if (currentPage === 'reviews') renderReviews();
    else if (currentPage === 'dashboard') renderDashboard();
  } catch (e) {
    alert(e.message);
  }
}

async function renderOverdue() {
  const content = document.getElementById('page-content');
  content.innerHTML = '<div class="empty-state"><div class="empty-icon">⏳</div><p>加载中...</p></div>';
  
  try {
    const risks = await apiRequest('/risks?overdue=true');
    
    if (risks.length === 0) {
      content.innerHTML = '<div class="empty-state"><div class="empty-icon">✅</div><p>太好了，暂无逾期整改项！</p></div>';
      return;
    }
    
    const filterHtml = `
      <div class="filter-bar">
        <div class="filter-item">
          <label>共 ${risks.length} 项逾期</label>
        </div>
      </div>
    `;
    
    let tableHtml = '<table><thead><tr><th>风险标题</th><th>项目</th><th>责任人</th><th>风险等级</th><th>状态</th><th>截止日期</th><th>操作</th></tr></thead><tbody>';
    risks.forEach(r => {
      tableHtml += `
        <tr>
          <td>${escapeHtml(r.title)}</td>
          <td>${escapeHtml(r.project_name || '-')}</td>
          <td>${escapeHtml(r.owner) || '-'}</td>
          <td><span class="risk-badge ${r.risk_color}">${r.risk_score}分</span></td>
          <td><span class="status-badge ${r.status}">${getStatusLabel(r.status)}</span></td>
          <td><span class="overdue-warning">${formatDate(r.deadline)}</span></td>
          <td><button class="btn btn-sm btn-primary" onclick="viewRiskDetail(${r.id})">处理</button></td>
        </tr>
      `;
    });
    tableHtml += '</tbody></table>';
    
    content.innerHTML = filterHtml + '<div class="card">' + tableHtml + '</div>';
  } catch (e) {
    content.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><p>加载失败: ${e.message}</p></div>`;
  }
}

async function renderWorkbench() {
  const content = document.getElementById('page-content');
  content.innerHTML = '<div class="empty-state"><div class="empty-icon">⏳</div><p>加载中...</p></div>';
  
  try {
    const data = await apiRequest('/statistics/dashboard');
    const owners = data.ownerStats.map(o => o.owner);
    
    const filterHtml = `
      <div class="filter-bar">
        <div class="filter-item">
          <label>选择责任人:</label>
          <select id="workbench-owner" onchange="loadWorkbenchRisks()">
            <option value="">请选择</option>
            ${owners.map(o => `<option value="${o}">${escapeHtml(o)}</option>`).join('')}
          </select>
        </div>
      </div>
    `;
    
    content.innerHTML = filterHtml + '<div id="workbench-content"></div>';
  } catch (e) {
    content.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><p>加载失败: ${e.message}</p></div>`;
  }
}

async function loadWorkbenchRisks() {
  const owner = document.getElementById('workbench-owner').value;
  const container = document.getElementById('workbench-content');
  
  if (!owner) {
    container.innerHTML = '<div class="empty-state"><div class="empty-icon">👤</div><p>请选择责任人</p></div>';
    return;
  }
  
  try {
    const risks = await apiRequest('/risks?owner=' + encodeURIComponent(owner));
    
    const activeRisks = risks.filter(r => r.status !== 'closed');
    const closedRisks = risks.filter(r => r.status === 'closed');
    
    const activeHtml = renderRiskCardList(activeRisks);
    const closedHtml = renderRiskCardList(closedRisks);
    
    container.innerHTML = `
      <div class="stat-cards">
        <div class="stat-card">
          <div class="stat-icon blue">📊</div>
          <div class="stat-info">
            <div class="stat-value">${risks.length}</div>
            <div class="stat-label">总风险数</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon orange">⚠️</div>
          <div class="stat-info">
            <div class="stat-value">${activeRisks.length}</div>
            <div class="stat-label">进行中</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon green">✅</div>
          <div class="stat-info">
            <div class="stat-value">${closedRisks.length}</div>
            <div class="stat-label">已完成</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon red">⏰</div>
          <div class="stat-info">
            <div class="stat-value">${risks.filter(r => isOverdue(r.deadline, r.status)).length}</div>
            <div class="stat-label">已逾期</div>
          </div>
        </div>
      </div>
      
      <div class="card">
        <div class="card-header"><span class="card-title">进行中风险</span></div>
        ${activeHtml}
      </div>
      
      <div class="card">
        <div class="card-header"><span class="card-title">已关闭风险</span></div>
        ${closedHtml}
      </div>
    `;
  } catch (e) {
    container.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><p>加载失败: ${e.message}</p></div>`;
  }
}

async function renderReviews() {
  const content = document.getElementById('page-content');
  content.innerHTML = '<div class="empty-state"><div class="empty-icon">⏳</div><p>加载中...</p></div>';
  
  try {
    const risks = await apiRequest('/risks');
    const allReviews = [];
    
    for (const risk of risks) {
      const reviews = await apiRequest('/risks/' + risk.id + '/reviews');
      reviews.forEach(r => {
        allReviews.push({ ...r, risk_title: risk.title, project_name: risk.project_name });
      });
    }
    
    allReviews.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    
    if (allReviews.length === 0) {
      content.innerHTML = '<div class="empty-state"><div class="empty-icon">✅</div><p>暂无复核记录</p></div>';
      return;
    }
    
    let tableHtml = '<table><thead><tr><th>风险标题</th><th>项目</th><th>复核人</th><th>结果</th><th>复核时间</th><th>意见</th><th>操作</th></tr></thead><tbody>';
    allReviews.forEach(r => {
      tableHtml += `
        <tr>
          <td>${escapeHtml(r.risk_title)}</td>
          <td>${escapeHtml(r.project_name || '-')}</td>
          <td>${escapeHtml(r.reviewer) || '-'}</td>
          <td><span class="status-badge ${r.result === 'passed' ? 'reviewing' : 'delayed'}">${r.result === 'passed' ? '通过' : '退回'}</span></td>
          <td>${formatDate(r.created_at)}</td>
          <td>${escapeHtml(r.remark) || '-'}</td>
          <td><button class="btn btn-sm btn-primary" onclick="viewRiskDetail(${r.risk_id})">详情</button></td>
        </tr>
      `;
    });
    tableHtml += '</tbody></table>';
    
    content.innerHTML = '<div class="card">' + tableHtml + '</div>';
  } catch (e) {
    content.innerHTML = `<div class="empty-state"><div class="empty-icon">❌</div><p>加载失败: ${e.message}</p></div>`;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      navigate(item.dataset.page);
    });
  });
  
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.querySelector('.modal-overlay').addEventListener('click', closeModal);
  
  document.getElementById('add-risk-btn').addEventListener('click', addRisk);
  document.getElementById('add-project-btn').addEventListener('click', addProject);
  
  navigate('dashboard');
});
