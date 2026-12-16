# 职业提示词库（可投稿・AI 审核）

一个能跑在自己电脑上的提示词库网站：**所有人可以浏览、搜索、复制，也可以投稿；投稿由服务端自动审核，通过后立刻进入词库，所有人可见。**



* 词库：15 个行业 / 30 个职业 / 123 条提示词

* 投稿：填表 → 服务端审核 → 通过即入库（带作者署名与「社区投稿」标记）

* 审核台：查看待复核、已通过、已驳回，管理员可手动放行或驳回

* 零依赖：只用 Node 内置模块，不需要 npm install

## 一、启动

双击 `start.bat`，或在命令行执行：



```
node server.js
```

启动后终端会打印三个地址：



| 用途         | 地址                                                         |
| ---------- | ---------------------------------------------------------- |
| 自己用        | [http://localhost:8787](http://localhost:8787)             |
| 同事在同一局域网访问 | http:// 你的内网 IP:8787                                       |
| 审核台        | [http://localhost:8787/admin](http://localhost:8787/admin) |

审核台默认口令：`admin123`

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



| 结果      | 触发条件                                                             |
| ------- | ---------------------------------------------------------------- |
| 直接驳回    | 含手机号 / 微信 / 邮箱 / 链接 / 推广话术；与库内条目相似度 ≥ 62%；`{{变量}}` 没配对；正文少于 60 字 |
| 自动通过并入库 | 无致命项，得分 ≥ 75                                                     |
| 转人工复核   | 得分 55–74，或缺少输出结构（要求 / 步骤 / 格式 / 字数等）                             |
| 驳回并给改法  | 得分 < 55                                                          |

配了 `AI_API_KEY` 后，会再请模型独立评一次，两次结果合并：规则命中致命项时模型不能放行；模型判通过但规则分过低则降为待复核。

## 四、目录说明



```
server.js              服务端：静态托管 + 投稿/审核/入库接口 + 审核台接口
public/
  index.html           词库首页（含投稿弹窗）
  app.js               前端逻辑
  base.css theme.css   样式
  admin.html admin.js  审核台
data/
  library.json         词库数据（审核通过后写回这里）
  submissions.json     全部投稿记录与审核结论
tools/
  build-seed.js        从原始单页重新生成 library.json
  extract-css.js       抽取样式
  test-audit.js        审核引擎分支测试（node tools/test-audit.js）
  reset-test-data.js   清空投稿记录、删除社区投稿条目
```

## 五、接口



| 方法   | 路径                                               | 说明                                      |
| ---- | ------------------------------------------------ | --------------------------------------- |
| GET  | `/api/library`                                   | 全量词库 + 统计                               |
| POST | `/api/submissions`                               | 投稿（匿名可用，同 IP 每分钟 5 次）                   |
| GET  | `/api/admin/submissions?status=pending&token=口令` | 投稿列表                                    |
| POST | `/api/admin/decision`                            | `{id, action:"approve"\|"reject"}` 人工处理 |

## 六、让外网的人也能投稿

现在这套只能在本机或同一局域网访问。要一个**别人在任何地方都能打开并投稿**的公网地址，需要一台能跑 Node 18+ 的服务器（云主机、容器都行）：



1. 把整个 `prompt-hub` 目录传上去

2. 启动 `node server.js`（可配 `PORT`，前面挂 Nginx 或直接开放端口）

3. 绑定域名与 HTTPS

没有服务器时，之前那个公开链接（只读版）只能看、不能投稿。

## 七、常见问题



* **同事打不开**：确认在同一 Wi-Fi / 局域网，且 Windows 防火墙放行了 8787 端口

* **改了数据没生效**：`data/library.json` 是运行时读取的，刷新页面即可；改 `server.js` 需要重启

* **投稿不见了**：审核台里按「全部」查，被驳回的会留在 `data/submissions.json`

* **想重新开始**：`node tools/reset-test-data.js` 清空投稿，`node tools/build-seed.js` 重建词库