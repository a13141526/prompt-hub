/**
 * 把「行业 → 职业」重排为「工作类型 → 工作环节」
 * 1) 合并 finance+legal、manufacturing+logistics
 * 2) 重命名各类型、重排顺序
 * 3) 从 content 里拆出视频相关条目到「AI 短视频」
 * 4) 新增 AI 短视频 / AI 绘图 的高频提示词
 */
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'data', 'library.json');
const lib = JSON.parse(fs.readFileSync(FILE, 'utf8'));

fs.writeFileSync(path.join(__dirname, '..', 'data', 'library.bak.json'), JSON.stringify(lib, null, 2), 'utf8');

const byId = {};
lib.industries.forEach((i) => { byId[i.id] = i; });

const now = new Date().toISOString();

/* ---------- 1. 合并 ---------- */
if (byId.legal && byId.finance) {
  byId.finance.roles = byId.finance.roles.concat(byId.legal.roles);
  lib.industries = lib.industries.filter((i) => i.id !== 'legal');
}
if (byId.logistics && byId.manufacturing) {
  byId.manufacturing.roles = byId.manufacturing.roles.concat(byId.logistics.roles);
  lib.industries = lib.industries.filter((i) => i.id !== 'logistics');
}

/* ---------- 2. 重命名 ---------- */
const META = {
  growth: { name: '市场与增长', icon: '📈' },
  ecommerce: { name: '电商运营', icon: '🛒' },
  education: { name: '教育培训', icon: '🎓' },
  medical: { name: '医疗健康', icon: '🩺' },
  finance: { name: '财务与法务', icon: '🧾' },
  hr: { name: '人力与行政', icon: '🗂️' },
  tech: { name: '编程与开发', icon: '💻' },
  design: { name: 'AI 绘图设计', icon: '🎨' },
  content: { name: '写作文案', icon: '✍️' },
  office: { name: '办公通用', icon: '📋' },
  sales: { name: '销售与客服', icon: '🤝' },
  consulting: { name: '数据与咨询', icon: '📊' },
  manufacturing: { name: '制造与供应链', icon: '🏭' }
};
Object.keys(META).forEach((id) => {
  if (byId[id]) { byId[id].name = META[id].name; byId[id].icon = META[id].icon; }
});

/* ---------- 3. 从 content 拆出视频条目 ---------- */
const VIDEO_RE = /短视频|视频|口播|分镜|脚本|直播|剪辑|镜头/;
let moved = [];
if (byId.content) {
  byId.content.roles.forEach((role) => {
    const keep = [];
    role.tasks.forEach((t) => {
      const hay = [t.title, t.scene, (t.tags || []).join(' '), t.prompt].join(' ');
      if (VIDEO_RE.test(hay)) moved.push(t); else keep.push(t);
    });
    role.tasks = keep;
  });
  byId.content.roles = byId.content.roles.filter((r) => r.tasks.length > 0);
}

/* ---------- 4. 新建 AI 短视频 ---------- */
function T(id, title, scene, prompt, tags) {
  return { id: id, title: title, scene: scene, prompt: prompt, tags: tags, author: '官方示例', source: 'seed', createdAt: now };
}

const videoNew = [
  T('avid_1', '15 秒带货口播脚本', '要在十几秒里讲清卖点，还得让人不划走。',
    '你是一名擅长短视频带货的编导。产品是「{{产品名}}」，核心卖点是「{{卖点}}」，目标人群是「{{人群}}」，价格带「{{价格}}」。\n请写一条 15 秒口播脚本，按下面的时间轴输出成表格，字段为：时间 / 画面 / 口播词 / 屏幕字幕。\n要求：\n1. 0-3 秒必须出现反差或痛点，让人停下来；\n2. 口播词用口语，单句不超过 15 个字；\n3. 结尾给一个明确的行动指令。\n最后另起一段说明：这条视频如果数据不好，最可能是哪一环节的问题。',
    ['口播', '带货', '15秒']),
  T('avid_2', '一条视频拆 10 个标题和封面', '视频剪好了，卡在标题和封面，发了没人点。',
    '你是短视频运营，负责提升点击率。这条视频的主题是「{{主题}}」，核心信息是「{{一句话说清视频讲了啥}}」，发布平台是「{{平台}}」。\n请产出：\n1. 10 个标题，分成三组（悬念式 4 个、利益式 3 个、身份共鸣式 3 个），每个不超过 20 字；\n2. 5 个封面文案方案，每个说明主文案、副文案、画面里该出现什么；\n3. 每组分别标注它更容易吸引哪类人。',
    ['标题', '封面', '点击率']),
  T('avid_3', '分镜脚本（可交给拍摄或 AI 生成）', '有了文案但不知道怎么拍，或者要交给 AI 视频工具生成。',
    '你是一名分镜师。把下面的口播稿拆成分镜表，稿子内容：「{{口播稿}}」。\n输出一张表格，字段为：镜号 / 时长（秒） / 景别 / 画面描述 / 人物动作 / 台词或字幕 / 转场方式。\n要求：\n1. 总时长控制在 {{总时长}} 秒内；\n2. 每 3 秒至少有一个画面变化，避免长时间一个镜头；\n3. 画面描述要具体到能直接画出来或直接喂给 AI 视频工具，写清环境、光线、主体位置。',
    ['分镜', '拍摄', 'AI视频']),
  T('avid_4', '拆解对标账号的爆款结构', '看到别人视频火了，但说不清它为什么火。',
    '你是短视频内容分析师。下面是竞品视频的完整文案与镜头描述：「{{视频内容或链接描述}}」，目标平台是「{{平台}}」。\n请逆向拆解它的结构：\n1. 逐段标出它做了什么（钩子 / 痛点 / 证明 / 转折 / 行动），每段几秒；\n2. 指出 3 个可复用的结构手法，并说明为什么有效；\n3. 给出一版换到我这个行业「{{我的行业}}」的改写框架，保留结构、替换内容。',
    ['拆解', '对标', '结构']),
  T('avid_5', '开头 3 秒钩子改写', '完播率低，前 3 秒就被划走。',
    '你是短视频编导，专门优化开头留人率。原来的开头是：「{{现在的开头}}」，视频讲的是「{{主题}}」，观众是「{{目标人群}}」。\n请给 8 个不同路数的 3 秒开头，每个不超过 20 字，路数包括：反常识、利益前置、身份点名、冲突、提问、数字、画面钩子、直接给结果。\n每个后面用一句话说明它为什么能留人，最后推荐一个并说明理由。',
    ['钩子', '完播率', '开头']),
  T('avid_6', '视频发布文案与话题', '视频做完了，发布时的文案和话题随手写，流量起不来。',
    '你是短视频运营。视频主题：「{{主题}}」，核心卖点或观点：「{{核心信息}}」，平台是「{{平台}}」，账号人设是「{{人设}}」。\n请输出：\n1. 一条发布文案，60 字以内，第一句就能让人想点开；\n2. 8 个话题标签，分成三档（大流量泛话题 3 个、垂直精准话题 3 个、长尾小话题 2 个）；\n3. 引导评论的一句话，要具体到让人有话可说，不要写「欢迎评论」。',
    ['发布', '文案', '话题'])
];

const imageNew = [
  T('aimg_1', '电商主图三版构图', '要上架新品，主图得先做出三版备选。',
    '你是电商视觉设计师。产品是「{{产品名}}」，核心卖点「{{卖点}}」，目标人群「{{人群}}」，价格带「{{价格}}」，主图尺寸「{{尺寸比如1:1}}」。\n请给出 3 个不同方向的主图方案，每个方案包含：\n1. 一句话方案定位（打动谁、靠什么打动）；\n2. 可直接用于 AI 绘图的画面描述（主体、背景、光线、构图、色调，200 字内）；\n3. 图上要放的文案（主文案不超过 8 字，副文案不超过 15 字）。\n三个方案分别偏：卖点直给、场景代入、质感高级。',
    ['主图', '电商', '构图']),
  T('aimg_2', '白底产品图转场景图', '手里只有白底产品图，想要有生活感的场景图。',
    '你是商业摄影指导。产品是「{{产品名}}」，材质和颜色是「{{描述}}」，希望呈现的生活方式是「{{比如清晨的厨房 / 通勤路上}}」。\n请写一段可直接使用的修图或生成指令，要求：\n1. 保留产品本体不变，只替换背景与光影；\n2. 描述背景里的 2-3 个陪衬物、光源方向和色温；\n3. 明确写出「不要改变产品形状、logo 和颜色」；\n4. 给出负面词（不要什么）。',
    ['改图', '场景', '产品图']),
  T('aimg_3', '海报主视觉（信息层级清楚）', '要做一张活动海报，字一多就乱。',
    '你是平面设计师。活动主题「{{主题}}」，时间「{{时间}}」，地点或渠道「{{地点}}」，面向人群「{{人群}}」，想要的情绪是「{{情绪}}」。\n请输出：\n1. 一张主视觉的画面描述（供 AI 生成，写清主体、场景、色调、留白位置）；\n2. 海报上的文字层级：主标题 / 副标题 / 时间地点 / 行动提示，各自写什么、放哪、多大；\n3. 三个配色方案，说明适合什么调性。\n注意：留白要够放字，别让主体压住文字区。',
    ['海报', '主视觉', '排版']),
  T('aimg_4', 'IP 形象设定与三视图', '想要一个能长期用的品牌或账号形象。',
    '你是角色设计师。品牌或账号是「{{名称}}」，做的是「{{业务}}」，想传递的性格是「{{比如靠谱、机灵、温柔}}」，受众是「{{人群}}」。\n请给出：\n1. 角色设定（物种或人形、年龄感、体型、标志性特征，各一句话）；\n2. 配色方案（主色、辅色、点缀色，附色值倾向描述）；\n3. 三视图与表情包的生成指令（正面、侧面、背面，加 4 个常用表情）；\n4. 使用规范：最小尺寸、禁止改动的地方。',
    ['IP', '角色设计', '品牌']),
  T('aimg_5', '一套图风格统一', '同一个账号发图，风格忽明忽暗不统一。',
    '你是视觉总监。我要为「{{账号或项目}}」做一组「{{数量}}」张配图，主题是「{{主题}}」。\n请先定义一套视觉规范：色调（主色与暗部倾向）、光线（方向与软硬）、质感（写实 / 扁平 / 胶片）、构图习惯（主体位置、留白比例）、禁止出现的元素。\n然后基于这套规范，给出这批图的逐张生成指令，每张一句话主题 + 一段画面描述，确保全部指令共享同一套规范词。',
    ['风格统一', '系列图', '规范']),
  T('aimg_6', '去背景与清理画面', '图里有杂物、路人或多余元素，要干净版本。',
    '你是修图师。原图里有多余元素：「{{描述要清掉的东西，位置和大小}}」，需要保留的主体是「{{主体描述}}」，图片用途是「{{用途}}」。\n请给出：\n1. 一段消除指令，说明要清掉什么、补什么（背景延伸方向、纹理、光影如何衔接）；\n2. 需要保留的边缘细节（发丝、透明边缘、投影）；\n3. 检查清单：处理完后要确认哪 4 件事，避免出现假边、重复纹理、光影不一致。',
    ['去杂物', '修图', '背景'])
];

moved = moved.map((t, i) => Object.assign(t, { id: 'avid_m' + i }));
const video = {
  id: 'ai-video',
  name: 'AI 短视频',
  icon: '🎬',
  roles: [
    { id: 'avid_script', name: '脚本与分镜', icon: '🎞️', desc: '从选题到分镜，把想法拆成能直接拍或直接生成视频的镜头表。', tasks: videoNew.slice(0, 4).concat(moved.slice(0, Math.ceil(moved.length / 2))) },
    { id: 'avid_publish', name: '发布与优化', icon: '🚀', desc: '标题、封面、开头钩子、发布文案与数据复盘。', tasks: videoNew.slice(4).concat(moved.slice(Math.ceil(moved.length / 2))) }
  ]
};

if (byId.design) {
  if (!byId.design.roles[0]) byId.design.roles[0] = { id: 'aimg_scene', name: '画面生成', icon: '🖼️', desc: '主图、场景图、海报。', tasks: [] };
  byId.design.roles[0].tasks = byId.design.roles[0].tasks.concat(imageNew.slice(0, 3));
  byId.design.roles.push({ id: 'aimg_brand', name: '品牌与修图', icon: '✨', desc: 'IP 形象、风格统一、清理画面。', tasks: imageNew.slice(3) });
}

/* ---------- 5. 排序 ---------- */
const ORDER = ['office', 'content', 'ai-video', 'ai-image-placeholder'];
const WANT = ['office', 'content', 'ai-video', 'design', 'tech', 'ecommerce', 'consulting', 'growth', 'sales', 'hr', 'finance', 'manufacturing', 'education', 'medical'];
const map = {};
lib.industries.forEach((i) => { map[i.id] = i; });
map['ai-video'] = video;
const ordered = [];
WANT.forEach((id) => { if (map[id]) { ordered.push(map[id]); delete map[id]; } });
Object.keys(map).forEach((id) => ordered.push(map[id]));

lib.industries = ordered;
lib.updatedAt = now;

const total = lib.industries.reduce((s, i) => s + i.roles.reduce((a, r) => a + r.tasks.length, 0), 0);
fs.writeFileSync(FILE, JSON.stringify(lib, null, 2), 'utf8');

console.log('分类:', lib.industries.map((i) => i.name + '(' + i.roles.reduce((a, r) => a + r.tasks.length, 0) + ')').join(' / '));
console.log('总条数:', total, '| 视频类移入:', moved.length, '| 新增:', videoNew.length + imageNew.length);
