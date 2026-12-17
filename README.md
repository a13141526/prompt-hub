# 提示词工作台（按工作类型分类 · 可投稿 · 自动审核）

一个能跑在自己电脑上、也能一键部署到公网的提示词库网站：**所有人可以浏览、搜索、一键复制，也可以投稿；投稿由服务端自动审核，通过后立刻进入词库。**

- 线上地址：https://prompt-hub-production-3a1d248f.up.railway.app
- 词库：14 类工作 / 33 个工作环节 / 135 条提示词，其中 31 条带「效果示例」
- 分类按工作类型来：办公通用、写作文案、AI 短视频、AI 绘图设计、编程与开发、电商运营、数据与咨询、市场与增长、销售与客服、人力与行政、财务与法务、制造与供应链、教育培训、医疗健康
- 首页是扁平卡片流：顶栏搜索 + 统计条 + 工作类型标签 + 细标签筛选 + 卡片网格，点一下复制，点「看全文」看提示词原文和效果示例
- 效果示例：生成类放成品图，文字类放「你填的信息 → AI 输出的样子」左右对比
- 投稿：填表（可附带效果文本）→ 服务端审核 → 通过即入库（带作者署名与「社区投稿」标记）
- 每张卡片都能「我要改一版」，表单自动带出原文，改完直接再投
- 「我的投稿」记录本机投过的条目和审核结果
- 分享链接：`?id=aimg_1` 直接打开某一条，`?type=design` 直接进入某个工作类型
- 审核台：查看待复核、已通过、已驳回，管理员可手动放行或驳回
- 零依赖：只用 Node 内置模块，不需要 npm install

## 一、启动（本地）

双击 `start.bat`，或在命令行执行：

```
node server.js
```

启动后终端会打印三个地址：

| 用途 | 地址 |
| --- | --- |
| 自己用 | http://localhost:8787 |
| 同一局域网 / 手机访问 | http://你的内网IP:8787 |
| 审核台 | http://localhost:8787/admin |

审核台口令：本地不设环境变量时默认 `admin123`；线上已通过 Railway 的 `ADMIN_TOKEN` 变量改为自定义口令（见第六节）

## 二、改成你自己的配置

在启动前设置环境变量（PowerShell 示例）：

```
$env:PORT="9000"
$env:ADMIN_TOKEN="换成你的口令"
$env:AI_API_KEY="你的模型 Key"
$env:AI_MODEL="模型名称"
$env:AI_BASE_URL="https://ark.cn-beijing.volces.com/api/v3"
node server.js
```

`AI_BASE_URL` 走 OpenAI 兼容的 `/chat/completions` 接口，换成别的服务商也可以。

## 三、审核是怎么判的

**不配模型也能全自动审核**，用的是内置规则引擎，判断四件事：有没有明确指令、有没有输出结构、是否可复用、是否合规。

| 结果 | 触发条件 |
| --- | --- |
| 直接驳回 | 含手机号 / 微信 / 邮箱 / 链接 / 推广话术；与库内条目相似度 ≥ 62%；`{{变量}}` 没配对；正文少于 60 字 |
| 自动通过并入库 | 无致命项，得分 ≥ 75 |
| 转人工复核 | 得分 55–74，或缺少输出结构（要求 / 步骤 / 格式 / 字数等） |
| 驳回并给改法 | 得分 < 55 |

配了 `AI_API_KEY` 后，会再请模型独立评一次，两次结果合并：规则命中致命项时模型不能放行；模型判通过但规则分过低则降为待复核。

## 四、目录说明

```
server.js              服务端：静态托管 + 投稿/审核/入库接口 + 审核台接口
public/
  index.html           首页（含详情弹窗、投稿弹窗、我的投稿弹窗）
  styles.css           首页与弹窗样式
  app.js               前端逻辑（筛选、搜索、复制、投稿、我的投稿）
  demo/                效果示例图（6 张 jpg）
  admin.html admin.js  审核台
  base.css theme.css   审核台沿用的旧样式
data/
  library.json         词库数据（审核通过后写回这里）
  submissions.json     全部投稿记录与审核结论
tools/
  build-seed.js        从原始单页重新生成 library.json
  reclassify.js        一次性：旧行业结构改为工作类型结构（不可重复运行）
  add-demo.js          一次性：给条目补效果示例字段
  push.js              把整个目录推到 GitHub（需要 GITHUB_TOKEN 环境变量）
  test-audit.js        审核引擎分支测试（node tools/test-audit.js）
  reset-test-data.js   清空投稿记录、删除社区投稿条目
  extract-css.js       抽取样式（历史脚本）
  sync-static-page.js  同步单页只读版（历史脚本）
```

本地另有 `data/library.bak.json`（改版前的 15 类 123 条）和 `data/library.bak2.json`（加效果示例前的备份），只做回滚用，不需要上传到线上。

## 五、接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/library` | 全量词库 + 统计（含任务的 demo 字段） |
| GET | `/api/config` | 当前审核引擎配置（是否启用模型） |
| GET | `/api/health` | 健康检查 |
| POST | `/api/submissions` | 投稿（匿名可用，同 IP 每分钟 5 次；字段含 title / scene / prompt / tags / industryId / roleId / demoText / author 等） |
| GET | `/api/admin/submissions?status=pending&token=口令` | 投稿列表 |
| POST | `/api/admin/decision` | `{id, action:"approve"\|"reject"}` 人工处理 |

每条任务的数据结构：`{ id, title, scene, prompt, tags[], author, source, createdAt }`，可选 `demo` 字段：

- 文字示例：`{ kind: "text", input: "你填的信息", output: "AI 输出的样子" }`
- 图片示例：`{ kind: "image", image: "/demo/xxx.jpg", caption: "说明" }`

## 六、线上部署与更新

线上跑在 Railway（免费档，无卡），绑定的仓库是 `github.com/a13141526/prompt-hub` 的 `main` 分支。**往 main 推送新提交，Railway 会自动拉取并重新部署，通常 1 分钟内生效。**

更新线上有两种方式：

1. 命令行推送（需要 GitHub token）：在仓库生成一个带 `repo` 权限的 token，然后执行

   ```
   $env:GITHUB_TOKEN="你的token"
   node tools/push.js
   ```

   脚本会逐个对比远端 sha，只更新有变化的文件。

2. 网页上传：打开仓库页面 → `Add file` → `Upload files`，把改动的文件拖进去 → `Commit changes`。

注意事项：

- 线上管理口令由 Railway 项目 `Variables` 里的 `ADMIN_TOKEN` 决定，线上已设为自定义口令（不要写进文档或提交到仓库）
- Railway 免费实例空闲会休眠，首次访问需要等几秒冷启动；重启后社区投稿的记录会丢失，内置的 135 条不受影响（它们写在仓库的 `data/library.json` 里）
- 需要持久保存社区投稿时，升级到带持久磁盘的付费档，或把审核通过的条目手动写回 `library.json` 一起提交

## 七、常见问题

- **页面提示「词库暂时读不出来」**：多半是 `data/library.json` 被改坏了（英文逗号或引号问题）。用备份覆盖回去：把 `data/library.bak2.json` 复制成 `library.json`
- **同事打不开本地服务**：确认在同一 Wi-Fi / 局域网，且 Windows 防火墙放行了 8787 端口
- **改了数据没生效**：`data/library.json` 是每次请求时读取的，刷新页面即可；改 `server.js` 需要重启服务
- **投稿不见了**（线上）：免费实例重启过会清空记录，属于平台限制
- **想重新开始**：`node tools/reset-test-data.js` 清空投稿，`node tools/build-seed.js` 重建词库
