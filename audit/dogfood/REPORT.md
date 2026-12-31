# 模拟真人测试（dogfood）报告 — wcz.zb-j.com

时间：2026-12-31（Asia/Kuala_Lumpur）
方法：真实 Chrome（1440×900），真实鼠标事件 `Input.dispatchMouseEvent` + 真实键盘 `Input.insertText` / `dispatchKeyEvent`，逐步截图；无 mock、无 JS `el.click()`。
审计复算：`bash tools/run_audit.sh --skip-render` → 13 步全 `rc=0`、`RUN PASS`、manifest 504 文件；`api_contract` same_shape 15/15。
复算记录（2026-12-31 08:40）：`run_audit.sh` 全 13 步（含 `pages_render`）rc=0 / `RUN PASS` / manifest_audit 505 文件 `sha256sum -c` 全 OK；`manifest.sha256` 发现 `web/index.html` 与旧清单不符（原因：注入 `wc-boot-fix.js` 启动遮罩修复脚本，属正式修复），已按当前 web 树重算（3130 → 3132 文件，含 `assets/js/wc-boot-fix.js` 与新静态页），旧清单备份 `manifest.sha256.bak-20261231`。

## 已通过的功能（实测）
- 登录页：账号/密码输入、勾选协议、点击「登录」→ 进入 `#/home`（克隆端任意账密可登录，符合本地夹具设计）。
- 首页：6734 模板、左侧 15 分类、卡片列表、卡片收藏星标。
- 搜索：点搜索框 → 弹窗输入「工商」→ 空格键触发 → 「找到模板 56 个」，列工商银行/工商网页/工商交易成功…。
- 搜索 → 点「工商交易成功」→ 编辑器 `#/images/pages/baseTool?imagesId=8ZfarDel` 正常渲染模板。
- 编辑器基础：手机型号切换（苹果18/17/16/14/11/7/X/阿拉伯）、安卓/苹果、状态图标开关、取时间（点击后时间字段 = 当前时刻 23:57，状态栏同步 23:57）、背景颜色/吸色/恢复、顶部通知设置、灵动岛设置、右侧字段列表、字段改文案（测试金额888.88，切换机型/刷新保持）。
- 编辑器模版：添加模版（弹窗输入名称 → 下拉出现 默认模版/添加模板C/模版2）、管理模版（收藏图片入口 → 输入名称 → 下拉切到该模板）、复制图片/保存图片按钮可点。
- 模板迁移/导入：点「一键全部导出」→「备份文件已生成 · 1 个图 1 套填写数据」+「再次下载备份」→ 触发下载 `旺财作图正版模板数据-20261230-2357.wcdata`。
- 首页弹窗：公告（内容完整）、卡密充值（含卡密输入框 + 取 消/确 定，取消可关闭）。
- 首页悬浮：卡密充值 / 系统设置 / 多开窗口 / 使用有效期（26663 天）。

## 发现并修复的缺陷
### Bug 1（已修复）：搜索进入 baseTool 编辑器 → 「模板加载失败，请重试；若登录已失效，请重新登录」
- 复现：搜索「工商」→ 点结果 → baseTool 页面 2 次必现失败。
- 根因（临时在 bundle catch 记录 `window.__tplErr` 定位，随后已还原）：
  1. 克隆后端把 SM4 密钥当 32 位 hex 串 SM2 加密，而前端是 `hex(TextEncoder(SM2明文))` 作 16 字节 SM4 key，即期望 **16 字符**密钥串 → `TypeError: Invalid value of cipher key`。
  2. `getVersionImagesBin` 的 lease 分支只读明文 `body.keyId`，前端把 `keyId` 放在 `body.data` 密文里 → lease 永不命中。
- 修复（`server/server.js`）：解密 `body.data` 后同时取 `imagesId` 与 `keyId`；SM4 密钥改 `crypto.randomBytes(8).toString('hex')`，`sm4Ecb` 用该串 UTF-8 字节作 key。备份 `server.js.bak-20261231-leasekey`。
- 验证：硬刷新后模板全内容渲染，0 broken img，0 console error。

### Bug 2（已修复）：「苹果17 / 苹果18」机型画布顶部一条 363×347 灰色块
- 根因：这两个机型状态栏走服务端渲染（前端 `POST /tu/menu/mobile-bar/render` 取 PNG），克隆后端当时返回 1×1 占位 PNG，被 `<img width="1300" height="auto">` 拉伸成整块灰色。
- 修复（`server/server.js` + 新依赖 `@resvg/resvg-js`）：按请求体 model（`time/battery/charging/signal/wifi/network/batteryNumber/tone/color/background`）用 SVG 重绘状态栏（时间 54px、5G、4 格信号、wifi、电池+数字+充电闪电、浅/深色+色调），`Resvg` 渲成 1206×171 PNG，按请求体缓存 64 条，异常回退占位。
- 验证：`curl` → `200 image/png 1206×171`（8417B）；浏览器内 `[data-server-phone] img naturalWidth=1206 naturalHeight=171`，苹果17 顶部显示 23:57 / 5G / 信号 / wifi / 黄色电池 97，灰块消失。
- 说明：源站原图无法取证（源站会话过期、不得再登录），本实现按前端契约 + 本地机型状态栏 DOM 布局重绘，非源站原图。备份 `server.js.bak-20261231-mobilebar`。

### Bug 3（已修复）：`/tu/auth/agent-site` 夹具比源站多 2 个字段
- 现象：`api_contract` 复算 `DIFF`，clone 多 `announcementPopupMode`、`usesDefaultAnnouncement`。
- 修复：删除 `server/fixtures/_tu_auth_agent-site.json` 这两个字段 → same_shape 15/15。

### Bug 4（已修复，审计工具）：`tools/refresh_contract.mjs` 解密 `getVersionImagesBin` 抛 `key is invalid`
- 根因：`sm-crypto` 的 `sm4` 把 string 型 key 当 hex 解析，16 字符密钥串被解析成 8 字节；契约改 16 字符密钥后该脚本失效（审计 `contract` 步 rc=1）。
- 修复：改传 `Array.from(Buffer.from(keyHex,'utf8'))` 字节数组；复跑 `contract` rc=0，解密后 7 键结构一致。

## 定性为环境级 / 源站能力缺失（不伪造）
- **保存图片 / 复制图片超时**：首轮曾记录「保存成功」，复测两次为 12–15s loading 后 toast（`图片生成超时，请重试` / `模板图片或字体尚未加载完成，请稍后重试`），无下载文件。逐项排除：7 张 `<img>` 全部 `complete:true` 有 naturalWidth；无 background-image；画布字体键 `document.fonts.load` 0–1ms `ok`；`WC_IH`/`AppleBold` woff2 HTTP 200。但本机无头 Chromium 上 `img.decode()` 对任何图片（含 about:blank data URI）3–5s 不 resolve，`canvas.drawImage` 正常取到像素 → 判为本机无头环境级问题，未改源站 bundle。
- **超级编辑器**：源站 401/403 且源码/素材中无该子应用 → 克隆端 `/wangcai-super-editor/session` 返回 501 JSON + nginx 反代，前端友好降级（不伪造）。
- **以图搜模板**：克隆端无图像检索库 → `/tu/menu/visual-search` 返回 501 JSON，弹窗显示降级文案。

## 第二轮补测（2026-12-31 08:3x，全部实测通过）
- **保存图片**：改用有头 Chrome（Xvfb `:99`，CDP 端口 9422，`tools/headful_save.mjs`）复测 → 点击 1s 后 toast「保存成功」，浏览器下载事件 `downloadWillBegin→completed`，落盘 `e8766a7c-...png` 764538 字节（1300×2819）；vision 目视：转账汇款 / 交易成功 / 状态栏 00:37 信号 wifi 电池 / 无灰块 / 无豆腐块。同环境 `img.decode()` 1ms 成功 → 确认「保存图片超时」为**无头 Chromium 环境级问题**，克隆端功能正常。
- **我的收藏**：首页卡片星标点击 → toast「收藏成功」→「我的收藏」面板出现该卡片（回单）；点面板内删除图标 → 卡片立即移除。增删均可用。
- **单图收藏**：编辑器右下「收藏图片」→ toast「收藏成功」并新增「收藏模板」标签页；首页「单图收藏」面板出现「工商交易成功」卡片；点 × → 卡片移除，面板回到「暂无单图收藏」。增删均可用。
- **模板迁移/导入（完整闭环）**：编辑器改字段（金额 888.88、业务摘要 测试摘要A，画布实时同步）→ 首页「模板迁移/导入」→「一键全部导出」→ 745 字节 `.wcdata`（NDJSON：首行 `format=wangcai-template-user-data, version=1, priority=[_images_pages_gongshang_page2]` + `kind=fields` 记录）→ 抽到 `/tmp/dl_test/import_test.wcdata` → 点「导入数据」走隐藏 `input[type=file][accept=.wcdata]` 设文件 → 弹窗「文件检查通过，请确认导入 1 个图 1 套填写数据 0 个自定义模板」+ 合并/覆盖说明 → 点「确认导入全部数据」→ 页面自动刷新（遮罩「正在准备工作台」）→ 重开该子模板，金额 888.88、业务摘要 测试摘要A 均已恢复。导出→导入→刷新后数据还原整链路通过。

## 仍未定性 / 待定
- ~~超级编辑器 501 待定~~ → 已补齐：克隆版自写最小子应用 `web/wangcai-super-editor/assets/index.html`，真浏览器实测可打开弹层、拖入图片、加文字并导出 400×600 PNG、点「关闭」回传关闭消息（2026-12-31）。
- ~~以图搜模板 501~~ → 已补齐：`tools/build_visual_index.py` 建 6479 条 16×24 RGB 特征索引，`POST /tu/menu/visual-search` 近邻检索；实测上传「支付宝2回单」底图 Top1 精确命中，点击结果跳转 `#/images/pages/baseTool?imagesId=aBVwdSze`。
- ~~995 条模板无底图~~ → 真因是 `bgImage` 为 `/__local-tuce/assets/images/<hash>.png` 引用而非内联 base64；新增 `tools/fetch_local_tuce.py` 匿名拉回 992 个文件（258MB）到 `web/__local-tuce/`，克隆站 `/__local-tuce/...` 返回 200，真浏览器打开「交通回单」底图渲染 2564×5120，以图搜原图 Top1 命中（score 0）。
- 「共 6734 个模板」与早前「6736 叶子」口径差异（菜单叶子含 2 条非模板项）。
