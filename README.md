# 提示词工作台（按工作类型分类 · 变量填空 · 可投稿 · 自动审核）

一个能跑在自己电脑上、也能一键部署到公网的提示词库网站：**所有人可以浏览、搜索、变量填空、一键复制、收藏和分享，也可以投稿；投稿由服务端自动审核，通过后立刻进入词库。**

- 线上地址：https://prompt-hub-production-3a1d248f.up.railway.app
- 词库：15 类工作 / 35 个工作环节 / 144 条提示词，其中 83 条带「效果示例」
- 分类按工作类型来：办公通用、求职就业、写作文案、AI 短视频、AI 绘图设计、编程与开发、电商运营、数据与咨询、市场与增长、销售与客服、人力与行政、财务与法务、制造与供应链、教育培训、医疗健康
- 首页是扁平卡片流：顶栏搜索 + 统计条 + 工作类型标签 + 细标签筛选 + 排序 + 卡片网格，点一下复制，点「看全文」看提示词原文和效果示例
- 变量填空：提示词里写了 `{{变量}}` 的条目，详情里会自动生成填空框，填完实时替换正文再复制
- 效果示例：生成类放成品图，文字类放「你填的信息 → AI 输出的样子」左右对比
- 收藏与分享：卡片右上角星标收藏（存在本机），「只看收藏」一键筛选；每条都有独立分享链接，可复制链接
- 排序与「新」角标：默认顺序 / 有示例优先 / 最近更新；新上架 14 天内带「新」标记
- 投稿：填表（可附带效果文本）→ 服务端审核（规则引擎，可选 AI 模型二次评审）→ 通过即入库（带作者署名与「社区投稿」标记）
- 每张卡片都能「我要改一版」，表单自动带出原文，改完直接再投
- 「我的投稿」记录本机投过的条目和审核结果
- 分享链接：`?id=aimg_1` 直接打开某一条，`?type=career` 直接进入某个工作类型
- 审核台（`/admin`）：投稿审核 + 词条管理（搜索、编辑、删除、新增、补示例）+ 数据看板（访问/复制统计、导出备份、立即同步）
- 零依赖：只用 Node 内置模块，不需要 npm install；图标与分享封面由服务端运行时生成，仓库里不放二进制图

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

审核台口令由环境变量 `ADMIN_TOKEN` 决定（线上已通过 Railway 变量设为自定义口令，不写进文档）；本地未设置时使用内置默认口令。

## 二、环境变量（都在 Railway 的 Variables 里配置）

| 变量 | 作用 | 不配置会怎样 |
| --- | --- | --- |
| `ADMIN_TOKEN` | 审核台口令 | 本地用内置默认口令；线上必须设置 |
| `AI_API_KEY` | 投稿审核时再请大模型评一次 | 只用规则引擎审核 |
| `AI_MODEL` | 模型名，默认 `doubao-seed-1-6-250615` | 同上 |
| `AI_BASE_URL` | 模型接口地址，默认 `https://ark.cn-beijing.volces.com/api/v3` | 同上 |
| `GITHUB_TOKEN` | 审核通过、后台改词条时自动把 `data/industries/*.json` 提交回仓库 | 改动只保存在当前服务器，重启后丢失（可用审核台「导出备份」手动保存） |
| `GITHUB_REPO` | 仓库名，默认 `a13141526/prompt-hub` | 同上 |
| `GITHUB_BRANCH` | 分支，默认 `main` | 同上 |
| `PORT` | 本地端口，默认 8787 | 平台自动分配 |

- `AI_BASE_URL` 走 OpenAI 兼容的 `/chat/completions` 接口。想换成 DeepSeek：`AI_BASE_URL=https://api.deepseek.com`、`AI_MODEL=deepseek-chat`、`AI_API_KEY=DeepSeek 的 key`。
- `GITHUB_TOKEN` 用 GitHub 的经典 token（勾 `repo`）或 Fine-grained token（给这个仓库 Contents 读写权限）即可。
- 访问统计（`stats.json`）是匿名次数，不记 IP 和身份，重启归零，属于正常现象。

本地 PowerShell 示例：

```
$env:PORT="9000"
$env:ADMIN_TOKEN="换成你的口令"
$env:AI_API_KEY="你的模型 Key"
node server.js
```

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
server.js              服务端：静态托管 + 投稿/审核/入库 + 统计 + 审核台接口 + GitHub 回写 + 动态 meta/sitemap/图标
public/
  index.html           首页（含详情弹窗、投稿弹窗、我的投稿弹窗）
  styles.css           首页与弹窗样式
  app.js               前端逻辑（筛选、搜索、排序、收藏、变量填空、复制、投稿、我的投稿）
  demo/                效果示例图
  admin.html admin.js  审核台（投稿审核 / 词条管理 / 数据看板）
  base.css theme.css   审核台沿用的样式
data/
  industries/          词库分片，每类一个 JSON（审核台改动会写回这里，并自动提交到 GitHub）
  industries-gz/       同一批分片的 gzip+base64 压缩版（首次部署用；存在同 id 的明文分片时以明文为准）
  library.json         合并版词库（服务端优先读分片，分片不存在时才读它；可用 tools/shard.js 从它重建分片）
  submissions.json     投稿记录（运行时生成，不提交仓库）
  stats.json           访问/复制统计（运行时生成，不提交仓库）
tools/
  shard.js             把 data/library.json 拆成 data/industries/*.json（会覆盖分片，后台改过词条后不要重跑）
  assets.js            运行时生成 favicon / 图标 / 分享封面（纯 Node，无二进制文件）
  add-career-and-demos.js  一次性：新增求职就业分类并补 43 条文字示例
  build-seed.js / reclassify.js / add-demo.js / push.js / test-audit.js / reset-test-data.js  历史脚本
```

## 五、接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/library` | 全量词库 + 统计（含 demos 计数） |
| GET | `/api/config` | 当前审核引擎配置（是否启用模型） |
| GET | `/api/health` | 健康检查（含 AI、GitHub 同步是否启用） |
| POST | `/api/hit` | 匿名计数：`{t:"view"\|"copy"\|"detail", id?}` |
| POST | `/api/submissions` | 投稿（匿名可用，同 IP 每分钟 5 次） |
| GET | `/api/admin/submissions?status=pending&token=口令` | 投稿列表 |
| POST | `/api/admin/decision?token=口令` | `{id, action:"approve"\|"reject"}` 人工处理 |
| GET | `/api/admin/tasks?token=口令` | 全部词条（带所属分类、是否带示例等） |
| POST | `/api/admin/task?token=口令` | `{action:"save"\|"create"\|"delete", ...}` 编辑 / 新增 / 删除词条，支持 `demoMode:"keep"\|"set"\|"clear"` |
| GET | `/api/admin/stats?token=口令` | 数据看板：今日/累计访问复制、近 14 天、最常复制、投稿与同步状态 |
| GET | `/api/admin/export?token=口令` | 导出完整备份（词库 + 投稿记录） |
| POST | `/api/admin/sync?token=口令` | 立即把词库分片同步到 GitHub |
| GET | `/sitemap.xml`、`/robots.txt` | 动态生成 |
| GET | `/favicon.ico`、`/favicon.svg`、`/icon-192.png`、`/icon-512.png`、`/apple-touch-icon.png`、`/og-cover.png`、`/site.webmanifest` | 运行时生成 |

每条任务的数据结构：`{ id, title, scene, prompt, tags[], author, source, createdAt }`，可选 `demo` 字段：

- 文字示例：`{ kind: "text", input: "你填的信息", output: "AI 输出的样子" }`
- 图片示例：`{ kind: "image", image: "/demo/xxx.jpg", caption: "说明" }`

## 六、线上部署与更新

线上跑在 Railway（免费档），绑定的仓库是 `github.com/a13141526/prompt-hub` 的 `main` 分支。**往 main 推送新提交，Railway 会自动拉取并重新部署，通常 1 分钟内生效。**

更新线上有两种方式：

1. 命令行推送（需要 GitHub token）：在仓库生成一个带 `repo` 权限的 token，然后执行

   ```
   $env:GITHUB_TOKEN="你的token"
   node tools/push.js
   ```

2. 网页上传：打开仓库页面 → `Add file` → `Upload files`，把改动的文件拖进去 → `Commit changes`。

注意事项：

- 线上管理口令由 Railway 项目 `Variables` 里的 `ADMIN_TOKEN` 决定，不要写进文档或提交到仓库
- Railway 免费实例空闲会休眠，首次访问需要等几秒冷启动
- 词库改动（审核通过 / 审核台编辑）只有在配置了 `GITHUB_TOKEN` 后才会写回仓库并持久保存；没配置时实例重启会回到仓库里的版本，可在审核台「数据看板 → 导出全部数据」先手动备份
- 投稿记录、访问统计保存在实例本地磁盘，重启会清空，属于平台限制

## 七、常见问题

- **页面提示「词库暂时读不出来」**：多半是分片 JSON 被改坏了（英文逗号或引号问题）。用本地备份还原：把 `data/library.bak3.json` 复制成 `library.json` 后执行 `node tools/shard.js` 重建分片
- **同事打不开本地服务**：确认在同一 Wi-Fi / 局域网，且 Windows 防火墙放行了 8787 端口
- **改了数据没生效**：词库每次请求时读取，刷新页面即可；改 `server.js` 需要重启服务
- **投稿不见了**（线上）：免费实例重启过会清空记录，属于平台限制
- **审核台改词条提示同步失败**：检查 Railway 的 `GITHUB_TOKEN` 是否有效、是否还有该仓库的写权限
