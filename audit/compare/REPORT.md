# 端到端对比测试审计 — wcz.zb-j.com（克隆）vs wcztnew.com（源站）

时间：2026-12-31 00:50（MYT） · 执行：Hermes · 目录：`/opt/wczt-clone/audit/compare/`

## 一、结论（一句话）
克隆站与源站在 **静态资产（全量 3162 文件）、模板数据（全量 6736 叶子）、接口契约、页型模板内容、功能流程** 五个面已达可交付一致；212 张页型快照全部有效；残差（像素 中位 5.65% / 最差 9.7%）已查明来源＝源站 jpg 快照重编码底噪 + 动态字段，无结构性缺失；全部审计步骤已一条命令自动化（`tools/run_audit.sh`）。

## 二、五维实测结果

### 1) 静态资产（**全量 3130 个本地文件**，另复核 32 条幽灵路径 = 审计 3162 行，对线上 wcztnew.com 同路径逐文件 sha256 对比）
- 结果：**SAME 3114 / DIFF 14 / CLONE_ONLY 2 / SPA_FALLBACK 32 / 源站 404 = 0 / 源站 403 = 0 / 网络错误 0**（耗时 130s，`tools/cmp_full.py`，明细 `assets_full.json`；比对带 `UA + Referer`，去掉 Referer 会有 32 个防盗链图片被源站 403）
- CLONE_ONLY：`seed.js`、`seed.json`（克隆端自加，源站无）
- SPA_FALLBACK 32 = `assets/image/canvas-wallpapers/*.webp`：这些路径两站都只返 SPA `index.html`（不是真资产，源站 sha 与源站 `index.html` 相同）；本地曾把回落 HTML 当图片存了 32 个占位文件（33536B），已删除并留档 `audit/compare/phantom_wallpapers/`，现由 nginx 回落 `404`；真实壁纸在同页前端引用的哈希名文件 `assets/images/*.webp`（66 个，均 SAME）
- 防风控：`/assets/images/*.png` 32 个防盗链图，不带 `Referer` 源站返 403（会被误判缺失），脚本已补 `UA + Referer` 后全部 SAME
- DIFF 14 = 已知补丁 7 个 JS + 有意改写的 7 个 html：
  - JS：`main-agency-{86b106b4a549,dadb84315a8f,584a6fe7823a,a9684089e9f0}.js`、`main-e5f981af.js`（`baseURL` 硬锁 `location.origin` + 克隆端 SM2 公钥替换 + `${VITE_AGENCY_ASSET_BASE_URL}||"https://wcztdl.com"`→`||""`）、`login-risk-{353294eef191,e97cdf037117}.js`（登录接口域改相对 + 域名常量置空）
  - html：`index.html`（仅 seed 注入 +29B，importmap 215 条与源站逐条一致）、`{bank-,chat-,}templates.html`、`welcome.html`、`assets/login-admission/relay-f845c78db673.html`、`assets/login-device/frame-eaea4ca206bc.html`（均为 `wcztnew.com / api.wcztnew.com → wcz.zb-j.com` 域名替换）
- ✅ **源站新构建（已核对）**：源站 `index.html` 的 importmap（215 条）与克隆端**逐条一致**，两站引用的 4 个 `main-agency` bundle 同名同组且克隆端全部存在；`index.html` 差异仅 1 处 = 克隆端插入 `<script src="/seed.js">`（+29 字节）。7 个 html 差异全部是 `wcztnew.com / api.wcztnew.com → wcz.zb-j.com` 域名替换（`patches_line_evidence_html.json`）；7 个 JS 差异见 `patches_line_evidence.json`。详见「三-D」。

### 2) 页型模板页面（212 个，克隆端逐个加载渲染 vs 原站采集快照）
- 渲染成功 **212/212**，console error **0**，页面报错 **0**
- DOM 文本（#showImage innerText）：数字归一后均值 **0.9667**（≥0.95：166 页，最低 0.8333 为 6 页只有状态栏时间 5 字 vs 7 字的小文本）；未归一 `raw_sim` 均值 **0.8782** / 中位 0.9203（差值为时间、金额、姓名、单号等动态值）
- 像素（>16 色阶差像素占比，1440×813）：
  - ≤5%：**29 页** / 5–10%：**183 页** / >10%：**0 页**
  - 中位 **5.65%**、均值 6.04%、P90 7.8%、最差 **9.7%（gongshang_page5）**、最好 1.9%（whats_page1）
  - 修复前（2026-12-30）：中位 6.5%、最差 17.5%、>10% 共 5 页 → 修复后全面下降（原因见「三-C」）
- 明细逐页：`pages_compare.json`、`text_sim.json`；克隆截图：`pages/*.png`；克隆文本：`pages/clone_render.jsonl`

### 3) 接口契约（15 个源站接口）
- 结构一致 **15/15**（含 pcMenuVersion 已按安全红线清空 menuVersionText）
- `POST /tu/menu/v2/getVersionImagesBin` 走**加密二进制**：响应 SM4 密文、`x-encrypted-key` 含 SM2 加密 key，**解密后**与源站比对顶层键 7 个一致（version/imagesData/imagesId/imageVersion/id/createUser/createTime）；样本 `VYTe1DHi` 一致（`api_bin_decrypt.json`，脚本 `tools/refresh_contract.mjs`）
- 已解决差异（3 个）：`cache-access`（RSA-OAEP 租约）、`checkVersion`（{data,data2,data3}）、`/tu/auth/7e1543c0…`（{data,data2,data3}）
- `GET /tu/auth/session-check` 无效 Bearer 401（符合预期），登录后 200
- 明细：`api_contract.json`

### 4) 网络层（源站采集 15 端点 vs 克隆端实测）
- 克隆端观测到 14 个（nginx 日志），第 15 个 `getVersionImagesBin` 端到端全链路已通（200 + gzip ~230KB）
- 克隆多出 4 个（源站采集未走过，已实现）：`/tu/auth/login`、`/tu/menu/all`、`/tu/auth/94108ea821b84bfc92566be989736d2b`（卡密）、`/api/public/login-recharge/context`
- 明细：`network.json`

### 5) 端到端功能流程（Playwright 实测）
- 登录页原站 vs 克隆：像素差 mean 0.24 / 0.3% 像素，差异图 `live/login_diff.png`
- 登录 → 首页：120 个分类卡，缩略图 120/120 加载成功
- 打开编辑器（gongshang/page6）：成功，URL 正确
- 刷新后登录态：保持
- console error / ≥400 响应：**0 / 0**
- `e2e_accept.mjs` / `e2e_lease.mjs` 均退出码 0（见 `run/*/`）

### 6) 模板数据（**全量 6736 叶子**，源站分类树 vs 本地 `data/tpl/`）
- 源站分类树（localStorage 键 `96eec3e6ed344143bec7a5c13ee76a37` 的 url 叶子）**6736** = 本地 `data/tpl/*.json` **6523** + 路径型叶子 **212** + 特殊 **1**
- 全量比对差异（check 只读结果落 `tpl_sync_check.json`，`--apply` 结果落 `tpl_sync.json`）：new **0** / changed_version **0** / changed_title **0** / removed **0** / missing_file **0** / stale_file **0**（`tpl_sync.json`，脚本 `tools/sync_tpl.mjs`）
- `/tu/menu/all` 已由空数组改为返回 `data/menu.json`（源站菜单结构已落盘）

## 三、审计发现（已闭环，归档）
1. **原 64 张登录页假快照已重采**（2026-12-30 23:24）：`tools/recapture64.js` 重采 64 张 jpg+html → 212/212 有效；旧图备份 `/root/scan/wczt-8.5.5/collect/pages_loginbak/`
2. **源站会话**：keepalive 已恢复（每 10 分钟验活）；token 无 TTL 字段，有效期由服务端控制（每日免费切换登录 6 次，超出每次扣 6h）
3. **静态资产 6 个 DIFF** 均为已知补丁
4. **模板数据**：`sync_tpl.mjs --apply` 已跑，`path_leaves=212` 跳过逻辑与保留旧元数据（title/folder/isPath）已修

## 三-C、视觉/文本残差根因与修复（2026-12-31 00:00–00:50）

**根因（已实测取证）**：源站页型渲染的字体取决于运行时状态 —— 从首页 SPA 路由跳转时 pinia `dataPathsUrlStores.fontTypes='2'`（拆字字体 `chaifen1..10, iphoneFont`，用于抗 OCR）；**深链/刷新会退回默认 `'1'`（仅 iphoneFont）**。
- 实测：源站 tab 全页 reload 后 `.template-surface` computed `font-family` = `iphoneFont`，store fontTypes='1'；从首页 push 则为 `chaifen1..10, iphoneFont`、store='2' → **克隆端行为与源站一致，不是克隆缺陷，是比对口径不对称**（源站快照用 SPA 跳转采，克隆渲染用 goto+reload）。
- 字体不同 → 字宽/行高不同 → 内容高度差 → `.canvas-page-content{height:2650px;overflow:hidden}` 截断位置不同（如 jianshe_page4 底部广告图被截、整页文字错位）。

**修复**：
- `tools/cmp_pages.mjs` 改为「登录 → 首页 → `location.hash` 路由跳转」与源站采集同流程；偶发 4 页（zhongxin_page1/2、zhongguoBrowser_page2/3）SPA 跳转不渲染 → 兜底 `localStorage.configFontTypesIndex='2'` + reload 重试（已实测克隆端 font-family 与源站一致：`chaifen1..10, iphoneFont`）。
- 结果：像素 >16 占比 中位 **6.5%→5.65%**，最差 **17.5%→9.7%**，>10% **5 页→0 页**；原最差 10 页（guangda_page1 17.5→5.5、jianshe_page4→6.6 等）全部 ≤9.7%。

**残差分解（实测量化）**：
- 源站快照是 **JPEG**（q≈80–85）；克隆 PNG 自回环压成同质量 JPEG 再比，gt16 底噪 = **2.9%（q85）/3.6%（q80）** → 占残差一半以上
- 动态字段（状态栏时钟、金额、姓名、单号、随机数）：`raw_sim` 均值 0.878；但 `corr(raw_sim, gt16) = 0.085`（弱相关）→ 文本差不是像素差主因
- 结构/资源：全量资产 DIFF 仅剩已知补丁；212 页 console error 0、无 4xx；归一文本一致 ⇒ **无结构性残差**

## 三-D、源站新构建漂移（已闭环：无需追新）
- 早前「源站已升级新构建、克隆端缺 19 个资源」的结论已推翻，实测核对：
  - 两站 `index.html` importmap 共 215 条映射，条目集合与值 **0 差异**，文件长度 17328 字节完全一致；
  - 两站 `index.html` 引用的 `main-agency-*` 为同一组（`584a6fe7823a`×1、`86b106b4a549`×2、`a9684089e9f0`×6、`dadb84315a8f`×1），克隆端 4 个文件全部存在（2099776–2182426 B）；
  - 克隆 web 树 vs 源站镜像（2769 文件）逐文件 sha256：**same 2762 / missing 0 / diff 7**（7 个 JS 全为已知补丁；`status.json` 是采集端产物，非站点资产）；
  - 其余 7 个 html DIFF：`index.html` = 插入 `/seed.js`（+29 B）；`{bank-,chat-,}templates.html`、`welcome.html` = canonical/og URL 域名替换（+8 B）；`relay-*.html` = 去掉 `https://api.wcztnew.com`（-23 B）；`frame-*.html` = 域名替换（-14 B）。
- 结论：**克隆端已与源站当前线上构建同版本**，无需追新；不存在缺失资源。

## 三-E、页面功能按钮端到端测试 + 模板实时漂移 + 夹具新鲜度（2026-12-31 05:25–05:50 最终版）

**按钮 E2E**（`tools/e2e_buttons.mjs`，路由取自 `/root/scan/wczt-8.5.5/collect/pages/*.meta.json` 的 `route`，页型用 `meta.code`（未知 code 直接报错退出）；产物 `buttons_e2e.jsonl`、`buttons_e2e_clone_v2.jsonl`、`buttons_e2e_summary.{json,md}`）：
- 重新登录源站一次（用户确认扣时）后双侧完整重测，源站会话 21:32Z 起有效、测试窗口 21:37:04–21:44:35 UTC
- 克隆端 **65/65 present+clicked，控制台错误 0**（首页 5 + 4 页型 `gongshang_page6`/`zhifubao_page35`/`aliPayLiaotian_page1`/`liaotian_page1` × 15）
- 源站端 **57 行全部有效（0 auth_expired），present 57 / clicked 57 / 控制台错误 0**；脚本在源站侧跳过每页 `saveimg`、`favimg`（避免向源站下载/写收藏数据），故 4×2=8 个动作只在克隆端验证
- **对比：57 对 57 对完全一致**（判据 = 弹层/消息/下拉项/本地键/错误；dText 随机不判同异）；早前 3 对不一致（search、bcsignal、lang）是源站探针旧选择器，换 `.workspace-search-main`、`.bc-button.mobile-select` 后重测全部一致
- 首页公告一致（夹具最新：「旺财作图正版」2026年12月31日 更新公告）

**模板实时漂移**（登录态下 `sync_tpl` 实时比对，非降级）：`new 0 / changed_version 0 / changed_title 0 / removed 0 / missing_file 0 / stale_file 0 / special 1 / path_leaves 212`，29s，`CHECK_ONLY` → 克隆 6736 叶子与源站当前完全一致

**夹具新鲜度**（`tools/refresh_fixtures.mjs --apply`）：`checked 9 / same 7 / diff 0 / na 2 / failed 0`（NA = 源站无此 API 的两个 `_api_public_*`，`_tu_menu_pcMenuVersion.json` 按安全红线跳过）

**「不扣时」机制现状**：`keepalive.sh` 每 10 分钟心跳，失效时重读 CDP → 注入冷备份 token（`restore_session.js`），**不调 `/tu/auth/login`**；本次重登后已更新 `localStorage_full.json`（600，30 键，2.64MB）并 `session-check success=true`。注意：注入只能复活服务端仍认的 token，过期后必须重登；一次性重登+全流程已封装 `tools/one_login_verify.sh`

## 四、复现命令（一条命令自动化）
- **全部一步跑**：`bash /opt/wczt-clone/tools/run_audit.sh`（实测约 18 分钟，含 212 页渲染 13 分钟）
  - `--skip-render`：复用 `clone_render.jsonl`，约 5 分钟
  - `--offline`：再跳过需回源站的 `cmp_full` / `sync_tpl`
  - 产物：`audit/compare/run/<UTC>/{index.tsv,*.log}` 与 `audit/compare/audit_run.json`（ok/failed/各步耗时/tail），可选步骤失败自动重试 3 次
  - 最近一次运行：`audit_run.json` at 2026-12-30T21:49Z（本地 12-31 05:49），13 步全 rc=0，`RUN PASS`（`cmp_full` 130s、`tpl_sync` 27s 实时、其余 ≤41s）
  - 源站会话失效时 `tpl_sync` 自动降级（`DEGRADED SESSION_INVALID ... use_cache=local-menu-baseline`）：改用源站目录树快照（`source_menu_tree.json`）比本地 tpl 自洽（missing/stale 0、special 1），并在 `tpl_sync_check.json` 的 `degraded` 字段写明，**不冒充实时漂移结论**
  - 步骤：1 `cmp_full` → 2 `tpl_sync` → 3 `cmp_live` → 4 `pages_render` → 5 `cmp_text` → 6 `cmp_assemble` → 7 `cmp_summary` → 7b `fixtures_refresh` → 8 `refresh_contract` → 9 `e2e_accept` → 10 `e2e_lease` → 11 `buttons_summary` → 12 `manifest_audit`
  - 按钮 E2E 需源站已登录的 CDP 浏览器，单跑：`cd /opt/wczt-clone/tools && PAGES=gongshang_page6,zhifubao_page35,aliPayLiaotian_page1,liaotian_page1 node e2e_buttons.mjs`（克隆端单独重测：`SIDES=clone OUT=.../buttons_e2e_clone_v2.jsonl`；单次登录整套：`bash tools/one_login_verify.sh`）
- 单步：
  - 全量资产：`THREADS=8 python3 /opt/wczt-clone/tools/cmp_full.py` → `assets_full.json`
  - 模板清单：`node /opt/wczt-clone/tools/sync_tpl.mjs`（只比对）/ `--apply`（写入）
  - 页型渲染：`node /opt/wczt-clone/tools/cmp_pages.mjs` → `pages/clone_render.jsonl`（`--codes a,b` 单页重渲）
  - 文本：`python3 /opt/wczt-clone/tools/cmp_text.py [jsonl]` → `text_sim.json`
  - 像素聚合：`python3 /opt/wczt-clone/tools/cmp_assemble.py` → `pages_compare.json`
  - 汇总：`python3 /opt/wczt-clone/tools/cmp_summary.py` → `pages_summary.json`
  - 契约：`node /opt/wczt-clone/tools/refresh_contract.mjs`；E2E：`node /opt/wczt-clone/tools/e2e_accept.mjs`、`e2e_lease.mjs`
  - 源站重采：`CDP_PORT=9422 node /root/scan/wczt-8.5.5/tools/recapture64.js --codes a,b`

## 五、证据清单
- `pages_compare.json`（212 条逐页指标）、`pages/*.png`（212 张）、`pages/clone_render.jsonl`、`text_sim.json`
- `pages_summary.json`、`assets.json`、`assets_full.json`、`tpl_sync.json`、`tpl_sync_check.json`、`api_contract.json`、`network.json`、`live.json`
- `audit_run.json`、`run/<UTC>/index.tsv` + 各步日志
- `live/{login_orig,login_clone,login_diff,home_clone,home_diff}.png|json`
- `js_diff/`（6 个源文件 + sha256）、`patches_line_evidence.json`（7 个 JS 逐行补丁证据）、`patches_line_evidence_html.json`（7 个 html 差异证据）
- `buttons_e2e.jsonl`、`buttons_e2e_clone_v2.jsonl`、`buttons_e2e_summary.{json,md}`、`fixtures_refresh.json`
- `api_bin_decrypt.json`、`api_auth.json`、`manifest.sha256`（克隆 web 树全量文件）、`manifest_audit.sha256`（本审计目录全部文件，剔除 `run/` 日志，`sha256sum -c` 全 OK）
