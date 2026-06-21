const assert = require('assert');
const http = require('http');

const BASE_URL = 'localhost';
const PORT = 3000;

let passed = 0;
let failed = 0;

function request(method, path, data = null) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: BASE_URL,
      port: PORT,
      path: '/api' + path,
      method: method,
      headers: { 'Content-Type': 'application/json' }
    };
    
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => body += chunk);
      res.on('end', () => {
        try {
          const json = body ? JSON.parse(body) : {};
          resolve({ status: res.statusCode, data: json });
        } catch (e) {
          resolve({ status: res.statusCode, data: body });
        }
      });
    });
    
    req.on('error', reject);
    
    if (data) {
      req.write(JSON.stringify(data));
    }
    req.end();
  });
}

function test(name, fn) {
  console.log(`\n=== ${name} ===`);
  try {
    fn();
    console.log(`✅ PASS: ${name}`);
    passed++;
  } catch (e) {
    console.log(`❌ FAIL: ${name}`);
    console.log(`   错误: ${e.message}`);
    failed++;
  }
}

function testAsync(name, fn) {
  return fn()
    .then(() => {
      console.log(`✅ PASS: ${name}`);
      passed++;
    })
    .catch((e) => {
      console.log(`❌ FAIL: ${name}`);
      console.log(`   错误: ${e.message}`);
      failed++;
    });
}

console.log('========================================');
console.log('  风险跟踪平台接口验证脚本');
console.log('========================================');

let projectId = null;
let riskId = null;
let measureId = null;
let delayId = null;

async function runTests() {
  console.log('\n📋 项目管理测试');
  
  await testAsync('创建项目', async () => {
    const res = await request('POST', '/projects', {
      name: '测试项目A',
      description: '这是一个测试项目',
      owner: '张三'
    });
    assert.strictEqual(res.status, 201, '状态码应为201');
    assert.ok(res.data.id, '应返回项目ID');
    assert.strictEqual(res.data.name, '测试项目A');
    projectId = res.data.id;
  });
  
  await testAsync('创建第二个项目', async () => {
    const res = await request('POST', '/projects', {
      name: '测试项目B',
      description: '另一个测试项目',
      owner: '李四'
    });
    assert.strictEqual(res.status, 201);
    assert.ok(res.data.id);
  });
  
  await testAsync('获取项目列表', async () => {
    const res = await request('GET', '/projects');
    assert.strictEqual(res.status, 200);
    assert.ok(Array.isArray(res.data));
    assert.ok(res.data.length >= 2, '至少应有2个项目');
  });
  
  await testAsync('按负责人筛选项目', async () => {
    const res = await request('GET', '/projects?owner=' + encodeURIComponent('张三'));
    assert.strictEqual(res.status, 200);
    assert.ok(Array.isArray(res.data));
    assert.strictEqual(res.data.length, 1);
    assert.strictEqual(res.data[0].owner, '张三');
  });
  
  await testAsync('获取单个项目', async () => {
    const res = await request('GET', '/projects/' + projectId);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.id, projectId);
  });
  
  await testAsync('更新项目', async () => {
    const res = await request('PUT', '/projects/' + projectId, {
      name: '测试项目A-更新',
      description: '更新后的描述',
      owner: '王五'
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.name, '测试项目A-更新');
    assert.strictEqual(res.data.owner, '王五');
  });
  
  console.log('\n⚠️  风险项管理测试');
  
  await testAsync('创建风险项 - 低风险(绿)', async () => {
    const res = await request('POST', '/risks', {
      project_id: projectId,
      title: '测试风险1 - 低风险',
      description: '一个低风险测试项',
      probability: 1,
      impact_level: 2,
      impact_scope: '小范围',
      owner: '张三',
      deadline: '2025-12-31'
    });
    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.data.risk_score, 2, '1*2=2分');
    assert.strictEqual(res.data.risk_color, 'green', '应为绿色');
    assert.strictEqual(res.data.status, 'identified');
  });
  
  await testAsync('创建风险项 - 中风险(黄)', async () => {
    const res = await request('POST', '/risks', {
      project_id: projectId,
      title: '测试风险2 - 中风险',
      probability: 2,
      impact_level: 3,
      owner: '李四',
      deadline: '2025-11-30'
    });
    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.data.risk_score, 6, '2*3=6分');
    assert.strictEqual(res.data.risk_color, 'yellow', '应为黄色');
    riskId = res.data.id;
  });
  
  await testAsync('创建风险项 - 较高风险(橙)', async () => {
    const res = await request('POST', '/risks', {
      project_id: projectId,
      title: '测试风险3 - 较高风险',
      probability: 3,
      impact_level: 4,
      owner: '王五'
    });
    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.data.risk_score, 12, '3*4=12分');
    assert.strictEqual(res.data.risk_color, 'orange', '应为橙色');
  });
  
  await testAsync('创建风险项 - 高风险(红)', async () => {
    const res = await request('POST', '/risks', {
      project_id: projectId,
      title: '测试风险4 - 高风险',
      probability: 5,
      impact_level: 5,
      owner: '赵六'
    });
    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.data.risk_score, 25, '5*5=25分');
    assert.strictEqual(res.data.risk_color, 'red', '应为红色');
  });
  
  await testAsync('风险评分边界验证 - 3分(绿)', async () => {
    const res = await request('POST', '/risks', {
      project_id: projectId,
      title: '边界测试-3分',
      probability: 1,
      impact_level: 3
    });
    assert.strictEqual(res.data.risk_score, 3);
    assert.strictEqual(res.data.risk_color, 'green');
  });
  
  await testAsync('风险评分边界验证 - 4分(黄)', async () => {
    const res = await request('POST', '/risks', {
      project_id: projectId,
      title: '边界测试-4分',
      probability: 1,
      impact_level: 4
    });
    assert.strictEqual(res.data.risk_score, 4);
    assert.strictEqual(res.data.risk_color, 'yellow');
  });
  
  await testAsync('风险评分边界验证 - 8分(黄)', async () => {
    const res = await request('POST', '/risks', {
      project_id: projectId,
      title: '边界测试-8分',
      probability: 2,
      impact_level: 4
    });
    assert.strictEqual(res.data.risk_score, 8);
    assert.strictEqual(res.data.risk_color, 'yellow');
  });
  
  await testAsync('风险评分边界验证 - 9分(橙)', async () => {
    const res = await request('POST', '/risks', {
      project_id: projectId,
      title: '边界测试-9分',
      probability: 3,
      impact_level: 3
    });
    assert.strictEqual(res.data.risk_score, 9);
    assert.strictEqual(res.data.risk_color, 'orange');
  });
  
  await testAsync('风险评分边界验证 - 15分(橙)', async () => {
    const res = await request('POST', '/risks', {
      project_id: projectId,
      title: '边界测试-15分',
      probability: 3,
      impact_level: 5
    });
    assert.strictEqual(res.data.risk_score, 15);
    assert.strictEqual(res.data.risk_color, 'orange');
  });
  
  await testAsync('风险评分边界验证 - 16分(红)', async () => {
    const res = await request('POST', '/risks', {
      project_id: projectId,
      title: '边界测试-16分',
      probability: 4,
      impact_level: 4
    });
    assert.strictEqual(res.data.risk_score, 16);
    assert.strictEqual(res.data.risk_color, 'red');
  });
  
  await testAsync('获取风险列表', async () => {
    const res = await request('GET', '/risks');
    assert.strictEqual(res.status, 200);
    assert.ok(Array.isArray(res.data));
    assert.ok(res.data.length >= 5, '至少应有5个风险项');
  });
  
  await testAsync('按项目筛选风险', async () => {
    const res = await request('GET', '/risks?project_id=' + projectId);
    assert.strictEqual(res.status, 200);
    assert.ok(res.data.length > 0);
    res.data.forEach(r => assert.strictEqual(r.project_id, projectId));
  });
  
  await testAsync('按责任人筛选风险', async () => {
    const res = await request('GET', '/risks?owner=' + encodeURIComponent('张三'));
    assert.strictEqual(res.status, 200);
    res.data.forEach(r => assert.strictEqual(r.owner, '张三'));
  });
  
  await testAsync('按风险颜色筛选', async () => {
    const res = await request('GET', '/risks?risk_color=red');
    assert.strictEqual(res.status, 200);
    res.data.forEach(r => assert.strictEqual(r.risk_color, 'red'));
  });
  
  await testAsync('按状态筛选风险', async () => {
    const res = await request('GET', '/risks?status=identified');
    assert.strictEqual(res.status, 200);
    res.data.forEach(r => assert.strictEqual(r.status, 'identified'));
  });
  
  await testAsync('获取风险详情', async () => {
    const res = await request('GET', '/risks/' + riskId);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.id, riskId);
    assert.ok(Array.isArray(res.data.measures));
    assert.ok(Array.isArray(res.data.logs));
    assert.ok(res.data.logs.length >= 1, '应有初始状态记录');
  });
  
  await testAsync('更新风险项', async () => {
    const res = await request('PUT', '/risks/' + riskId, {
      title: '测试风险2 - 更新后',
      probability: 4,
      impact_level: 5
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.title, '测试风险2 - 更新后');
    assert.strictEqual(res.data.risk_score, 20);
    assert.strictEqual(res.data.risk_color, 'red');
  });
  
  console.log('\n🔄 状态流转测试');
  
  await testAsync('状态流转: identified -> rectifying', async () => {
    const res = await request('POST', '/risks/' + riskId + '/status', {
      to_status: 'rectifying',
      operator: '测试员',
      remark: '开始整改'
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.status, 'rectifying');
  });
  
  await testAsync('状态流转: rectifying -> reviewing', async () => {
    const res = await request('POST', '/risks/' + riskId + '/status', {
      to_status: 'reviewing',
      operator: '测试员',
      remark: '提交复核'
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.status, 'reviewing');
  });
  
  await testAsync('非法状态流转应被拒绝', async () => {
    const res = await request('POST', '/risks/' + riskId + '/status', {
      to_status: 'identified',
      operator: '测试员'
    });
    assert.strictEqual(res.status, 400, '非法流转应返回400');
    assert.ok(res.data.error, '应有错误信息');
  });
  
  await testAsync('状态变更记录查询', async () => {
    const res = await request('GET', '/risks/' + riskId + '/logs');
    assert.strictEqual(res.status, 200);
    assert.ok(Array.isArray(res.data));
    assert.ok(res.data.length >= 3, '至少应有3条状态记录');
  });
  
  console.log('\n📝 整改措施测试');
  
  await testAsync('添加整改措施', async () => {
    const res = await request('POST', '/risks/' + riskId + '/measures', {
      content: '整改措施1：加强代码审查',
      owner: '开发组',
      deadline: '2025-11-15'
    });
    assert.strictEqual(res.status, 201);
    assert.ok(res.data.id);
    assert.strictEqual(res.data.content, '整改措施1：加强代码审查');
    measureId = res.data.id;
  });
  
  await testAsync('添加第二条整改措施', async () => {
    const res = await request('POST', '/risks/' + riskId + '/measures', {
      content: '整改措施2：增加测试用例',
      owner: '测试组'
    });
    assert.strictEqual(res.status, 201);
  });
  
  await testAsync('获取整改措施列表', async () => {
    const res = await request('GET', '/risks/' + riskId + '/measures');
    assert.strictEqual(res.status, 200);
    assert.ok(Array.isArray(res.data));
    assert.strictEqual(res.data.length, 2);
  });
  
  await testAsync('更新整改措施', async () => {
    const res = await request('PUT', '/measures/' + measureId, {
      content: '整改措施1：加强代码审查(更新)',
      status: 'doing'
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.status, 'doing');
  });
  
  console.log('\n⏰ 延期申请测试');
  
  await testAsync('先将风险重置为整改中状态', async () => {
    await request('POST', '/risks/' + riskId + '/status', {
      to_status: 'rectifying',
      operator: '测试员'
    });
    const res = await request('GET', '/risks/' + riskId);
    assert.strictEqual(res.data.status, 'rectifying');
  });
  
  await testAsync('提交延期申请', async () => {
    const res = await request('POST', '/risks/' + riskId + '/delays', {
      reason: '开发资源不足，需要延期',
      new_deadline: '2025-12-31',
      applicant: '张三'
    });
    assert.strictEqual(res.status, 201);
    assert.ok(res.data.id);
    assert.strictEqual(res.data.status, 'pending');
    delayId = res.data.id;
  });
  
  await testAsync('获取延期申请列表', async () => {
    const res = await request('GET', '/risks/' + riskId + '/delays');
    assert.strictEqual(res.status, 200);
    assert.ok(Array.isArray(res.data));
    assert.ok(res.data.length >= 1);
  });
  
  console.log('\n✅ 复核流程测试');
  
  await testAsync('先将风险置为待复核状态', async () => {
    const res = await request('POST', '/risks/' + riskId + '/status', {
      to_status: 'reviewing',
      operator: '测试员'
    });
    assert.strictEqual(res.data.status, 'reviewing');
  });
  
  await testAsync('复核退回', async () => {
    const res = await request('POST', '/risks/' + riskId + '/review', {
      reviewer: '复核人A',
      result: 'returned',
      remark: '整改不彻底，需重新整改'
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.status, 'rectifying', '退回后应为整改中');
  });
  
  await testAsync('复核记录 - 退回记录已保存', async () => {
    const res = await request('GET', '/risks/' + riskId + '/reviews');
    assert.strictEqual(res.status, 200);
    assert.ok(res.data.length >= 1);
    assert.strictEqual(res.data[0].result, 'returned');
  });
  
  await testAsync('再次提交复核', async () => {
    const res = await request('POST', '/risks/' + riskId + '/status', {
      to_status: 'reviewing',
      operator: '测试员'
    });
    assert.strictEqual(res.data.status, 'reviewing');
  });
  
  await testAsync('复核通过', async () => {
    const res = await request('POST', '/risks/' + riskId + '/review', {
      reviewer: '复核人A',
      result: 'passed',
      remark: '整改合格，风险关闭'
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.status, 'closed', '通过后应为已关闭');
  });
  
  await testAsync('复核记录 - 两条记录', async () => {
    const res = await request('GET', '/risks/' + riskId + '/reviews');
    assert.strictEqual(res.data.length, 2);
    const results = res.data.map(r => r.result).sort();
    assert.deepStrictEqual(results, ['passed', 'returned']);
  });
  
  console.log('\n⏰ 延期审批测试');
  
  await testAsync('创建一个新风险用于延期测试', async () => {
    const res = await request('POST', '/risks', {
      project_id: projectId,
      title: '延期测试风险',
      probability: 2,
      impact_level: 2,
      owner: '测试员',
      deadline: '2025-01-01'
    });
    riskId = res.data.id;
    await request('POST', '/risks/' + riskId + '/status', {
      to_status: 'rectifying',
      operator: '测试员'
    });
    assert.strictEqual(res.status, 201);
  });
  
  await testAsync('提交延期申请', async () => {
    const res = await request('POST', '/risks/' + riskId + '/delays', {
      reason: '测试延期审批',
      new_deadline: '2025-06-30',
      applicant: '申请人A'
    });
    delayId = res.data.id;
    assert.strictEqual(res.data.status, 'pending');
  });
  
  await testAsync('审批通过延期申请', async () => {
    const res = await request('POST', '/delays/' + delayId + '/approve', {
      approver: '审批人B',
      approve_remark: '同意延期'
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.status, 'approved');
    
    const riskRes = await request('GET', '/risks/' + riskId);
    assert.strictEqual(riskRes.data.status, 'delayed', '风险状态应为delayed');
    assert.strictEqual(riskRes.data.deadline.slice(0, 10), '2025-06-30', '截止日期已更新');
  });
  
  console.log('\n📊 逾期统计测试');
  
  await testAsync('创建逾期风险', async () => {
    const res = await request('POST', '/risks', {
      project_id: projectId,
      title: '逾期风险测试',
      probability: 3,
      impact_level: 3,
      owner: '逾期测试员',
      deadline: '2020-01-01'
    });
    assert.strictEqual(res.status, 201);
  });
  
  await testAsync('查询逾期整改列表', async () => {
    const res = await request('GET', '/risks?overdue=true');
    assert.strictEqual(res.status, 200);
    assert.ok(Array.isArray(res.data));
    assert.ok(res.data.length >= 1, '至少有1个逾期风险');
    res.data.forEach(r => {
      assert.notStrictEqual(r.status, 'closed', '逾期风险不应已关闭');
      assert.ok(new Date(r.deadline) < new Date(), '截止日期应早于今天');
    });
  });
  
  console.log('\n📈 统计看板测试');
  
  await testAsync('获取统计数据', async () => {
    const res = await request('GET', '/statistics/dashboard');
    assert.strictEqual(res.status, 200);
    assert.ok(typeof res.data.totalRisks === 'number');
    assert.ok(typeof res.data.totalProjects === 'number');
    assert.ok(typeof res.data.overdueCount === 'number');
    assert.ok(Array.isArray(res.data.statusStats));
    assert.ok(Array.isArray(res.data.colorStats));
    assert.ok(Array.isArray(res.data.projectStats));
    assert.ok(Array.isArray(res.data.ownerStats));
  });
  
  await testAsync('项目风险统计正确', async () => {
    const res = await request('GET', '/statistics/dashboard');
    const projectStat = res.data.projectStats.find(p => p.id === projectId);
    assert.ok(projectStat, '应找到测试项目统计');
    assert.ok(projectStat.total_risks > 0, '项目应有风险');
  });
  
  await testAsync('责任人统计正确', async () => {
    const res = await request('GET', '/statistics/dashboard');
    assert.ok(res.data.ownerStats.length > 0, '应有责任人统计');
  });
  
  console.log('\n🧹 删除操作测试');
  
  await testAsync('删除整改措施', async () => {
    const res = await request('DELETE', '/measures/' + measureId);
    assert.strictEqual(res.status, 200);
    
    const listRes = await request('GET', '/risks/' + riskId + '/measures');
    assert.strictEqual(listRes.data.length, 0, '应只剩0条（不同风险）');
  });
  
  await testAsync('删除风险项', async () => {
    const res = await request('DELETE', '/risks/' + riskId);
    assert.strictEqual(res.status, 200);
    
    const getRes = await request('GET', '/risks/' + riskId);
    assert.strictEqual(getRes.status, 404, '删除后应返回404');
  });
  
  console.log('\n========================================');
  console.log(`  测试完成: ${passed} 通过, ${failed} 失败`);
  console.log('========================================');
  
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(e => {
  console.error('测试执行出错:', e.message);
  console.error('请确保服务已启动: npm start');
  process.exit(1);
});
