// 审核引擎单元测试：不发起网络请求，只用中性样例验证分支
const path = require('path');
const fs = require('fs');
const { ruleAudit } = require(path.resolve(__dirname, '..', 'server.js'));

const lib = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'data', 'library.json'), 'utf8'));
const base = { industryId: 'consulting', industryName: '咨询 / 战略', roleId: 'consultant', roleName: '管理咨询顾问' };

const cases = [
  {
    name: '过短的提示词应被驳回',
    sub: Object.assign({}, base, { title: '询价邮件', scene: '发询价', prompt: '请帮我写一封询价邮件，问清楚价格和交期。', tags: ['邮件'] }),
    expect: 'rejected'
  },
  {
    name: '中等完整度应进入待复核',
    sub: Object.assign({}, base, {
      title: '给供应商的催货消息',
      scene: '交期临近但供应商没有反馈时使用',
      prompt: '你是采购跟单，请帮我写一条催货消息发给{{供应商}}，订单号{{订单号}}，原定交期{{日期}}。要求：语气坚定但不撕破脸，说明延期的具体影响，给出明确回复时间。',
      tags: ['催货']
    }),
    expect: 'pending'
  },
  {
    name: '结构完整的原创条目应通过',
    sub: Object.assign({}, base, {
      title: '整理客户会议的行动项',
      scene: '客户会议结束后，需要把口头共识变成可追踪的任务',
      prompt: '你是项目助理，请把下面的会议记录整理成行动项清单。原始记录：{{会议记录}}\n要求：\n1. 每条行动项写明负责人、截止时间、交付标准；\n2. 区分已确认和待确认，待确认的标注需要向谁核实；\n3. 用表格输出，不超过 10 条；\n4. 最后列出 3 个尚未达成一致的问题。\n语言简洁，不要复述讨论过程。',
      tags: ['会议', '行动项']
    }),
    expect: 'approved'
  },
  {
    name: '与库内条目高度重复应被驳回',
    sub: Object.assign({}, base, {
      title: '行业研究框架模板',
      scene: '接到新行业时的研究地图',
      prompt: '请为「{{行业}}」搭一份行业研究框架，研究目的是 {{目的（投资判断/进入决策/竞品跟踪）}}，客户是 {{客户类型}}。\n输出：\n1. 行业边界与产业链地图（上游、中游、下游各是谁，价值怎么分配）；\n2. 5 个关键驱动因素，各配一个可量化的观测指标；\n3. 竞争格局：集中度、主要玩家类型、进入壁垒；\n4. 3 个正在发生的变化，说明它改变了谁的成本或议价能力；\n5. 该行业最容易被误判的 3 个认知；\n6. 研究清单：需要哪些数据、从哪拿、大概多久能拿到。',
      tags: ['行业研究']
    }),
    expect: 'rejected'
  }
];

let pass = 0;
cases.forEach(c => {
  const r = ruleAudit(c.sub, lib);
  const ok = r.decision === c.expect;
  if (ok) pass++;
  console.log((ok ? 'PASS' : 'FAIL') + ' | ' + c.name + ' | expect=' + c.expect + ' got=' + r.decision + ' score=' + r.score);
  if (r.reasons.length) console.log('       理由: ' + r.reasons.join(' / '));
});

console.log('\n' + pass + '/' + cases.length + ' passed');
