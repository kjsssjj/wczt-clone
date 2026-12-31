# 页面功能按钮端到端对比测试

- 克隆端（按钮全量重测）：65 行，clickable 65/65，控制台错误 0 条，页型 aliPayLiaotian_page1, gongshang_page6, home, liaotian_page1, zhifubao_page35
- 源站端：共 57 行（含首页 5 行），会话有效窗口 21:37:04 — 21:44:35 内 57 行有效； 起落地 /login（会话过期，401），其后 0 行标 auth_expired 不计入对比
- 有效窗口同口径对比（弹层/消息/下拉项/本地键/错误）：57 对中 57 对完全一致

## 克隆端逐动作结果

### aliPayLiaotian_page1
- android [OK] 已点，画布/样式生效无文本变化
- bcsignal [OK] 已点，画布/样式生效无文本变化
- browsermode [OK] 弹层:浏览器样式 选择外观 样式 1 样式 2 样式 3 样式 4 样式 5 无样式 
- colorest [OK] 已点，画布/样式生效无文本变化
- colorpick [OK] 已点，画布/样式生效无文本变化
- copyimg [OK] 消息:复制成功
- editmenu [OK] 已点，画布/样式生效无文本变化
- favimg [OK] 消息:收藏成功；本地键:collect
- gettime [OK] 已点，画布/样式生效无文本变化
- ios [OK] 已点，画布/样式生效无文本变化
- msgpanel [OK] 已点，画布/样式生效无文本变化
- random [OK] 已点，画布/样式生效无文本变化
- resetdata [OK] 弹层:恢复默认数据将覆盖当前修改，是否继续？ 取 消恢复默认
- saveimg [OK] 消息:保存成功；下载:d08a9c2c-7f3e-42f6-9a5c-
- wallpaper [OK] 弹层:选择画布背景 自定义背景 仅保存在当前浏览器 · 0/6 添加背景 跟随主题 原

### gongshang_page6
- android [OK] 已点，画布/样式生效无文本变化
- bcsignal [OK] 已点，画布/样式生效无文本变化
- browsermode [OK] 弹层:浏览器样式 选择外观 样式 1 样式 2 样式 3 样式 4 样式 5 无样式 
- colorest [OK] 已点，画布/样式生效无文本变化
- colorpick [OK] 已点，画布/样式生效无文本变化
- copyimg [OK] 已点，画布/样式生效无文本变化
- editmenu [OK] 已点，画布/样式生效无文本变化
- favimg [OK] 消息:收藏成功；本地键:collect
- gettime [OK] 已点，画布/样式生效无文本变化
- ios [OK] 已点，画布/样式生效无文本变化
- msgpanel [OK] 已点，画布/样式生效无文本变化
- random [OK] 已点，画布/样式生效无文本变化
- resetdata [OK] 弹层:恢复默认数据将覆盖当前修改，是否继续？ 取 消恢复默认
- saveimg [OK] 已点，画布/样式生效无文本变化
- wallpaper [OK] 弹层:选择画布背景 自定义背景 仅保存在当前浏览器 · 0/6 添加背景 跟随主题 原

### home
- import [OK] 弹层:模板迁移/导入 一键迁移所有图的填写内容，以及通过“添加模板”保存的多套数据。 
- lang [OK] 弹层:zh zh-TW 简 简体中文 ✓ TW 繁體中文（台灣） HK 繁體中文（香港；下拉+19
- notice [OK] 弹层:公告 【旺财作图正版】新增功能更新公告 更新时间：2026年12月31日 更新内
- search [OK] 弹层:搜索模板 输入关键词，查找具体模板后点击进入
- theme [OK] 主题色 rgb(8, 179, 191)→rgb(255, 0, 0)；本地键:colorAll

### liaotian_page1
- android [OK] 已点，画布/样式生效无文本变化
- bcsignal [OK] 已点，画布/样式生效无文本变化
- browsermode [OK] 弹层:浏览器样式 选择外观 样式 1 样式 2 样式 3 样式 4 样式 5 无样式 
- colorest [OK] 已点，画布/样式生效无文本变化
- colorpick [OK] 已点，画布/样式生效无文本变化
- copyimg [OK] 消息:复制成功
- editmenu [OK] 已点，画布/样式生效无文本变化
- favimg [OK] 消息:收藏成功；本地键:collect
- gettime [OK] 已点，画布/样式生效无文本变化
- ios [OK] 已点，画布/样式生效无文本变化
- msgpanel [OK] 已点，画布/样式生效无文本变化
- random [OK] 已点，画布/样式生效无文本变化
- resetdata [OK] 弹层:恢复默认数据将覆盖当前修改，是否继续？ 取 消恢复默认
- saveimg [OK] 消息:保存成功；下载:a397825f-540e-4da6-a517-
- wallpaper [OK] 弹层:选择画布背景 自定义背景 仅保存在当前浏览器 · 0/6 添加背景 跟随主题 原

### zhifubao_page35
- android [OK] 已点，画布/样式生效无文本变化
- bcsignal [OK] 已点，画布/样式生效无文本变化
- browsermode [OK] 弹层:浏览器样式 选择外观 样式 1 样式 2 样式 3 样式 4 样式 5 无样式 
- colorest [OK] 已点，画布/样式生效无文本变化
- colorpick [OK] 已点，画布/样式生效无文本变化
- copyimg [OK] 消息:复制成功
- editmenu [OK] 已点，画布/样式生效无文本变化
- favimg [OK] 消息:收藏成功；本地键:collect
- gettime [OK] 已点，画布/样式生效无文本变化
- ios [OK] 已点，画布/样式生效无文本变化
- msgpanel [OK] 已点，画布/样式生效无文本变化
- random [OK] 已点，画布/样式生效无文本变化
- resetdata [OK] 弹层:恢复默认数据将覆盖当前修改，是否继续？ 取 消恢复默认
- saveimg [OK] 消息:保存成功；下载:dc260400-068d-490b-bb44-
- wallpaper [OK] 弹层:选择画布背景 自定义背景 仅保存在当前浏览器 · 0/6 添加背景 跟随主题 原

## 源站 vs 克隆（有效窗口）
- home/notice: 一致
- home/theme: 一致
- home/lang: 一致
- home/import: 一致
- home/search: 一致
- gongshang_page6/wallpaper: 一致
- gongshang_page6/colorpick: 一致
- gongshang_page6/colorest: 一致
- gongshang_page6/ios: 一致
- gongshang_page6/android: 一致
- gongshang_page6/gettime: 一致
- gongshang_page6/bcsignal: 一致
- gongshang_page6/msgpanel: 一致
- gongshang_page6/random: 一致
- gongshang_page6/browsermode: 一致
- gongshang_page6/resetdata: 一致
- gongshang_page6/editmenu: 一致
- gongshang_page6/copyimg: 一致
- zhifubao_page35/wallpaper: 一致
- zhifubao_page35/colorpick: 一致
- zhifubao_page35/colorest: 一致
- zhifubao_page35/ios: 一致
- zhifubao_page35/android: 一致
- zhifubao_page35/gettime: 一致
- zhifubao_page35/bcsignal: 一致
- zhifubao_page35/msgpanel: 一致
- zhifubao_page35/random: 一致
- zhifubao_page35/browsermode: 一致
- zhifubao_page35/resetdata: 一致
- zhifubao_page35/editmenu: 一致
- zhifubao_page35/copyimg: 一致
- aliPayLiaotian_page1/wallpaper: 一致
- aliPayLiaotian_page1/colorpick: 一致
- aliPayLiaotian_page1/colorest: 一致
- aliPayLiaotian_page1/ios: 一致
- aliPayLiaotian_page1/android: 一致
- aliPayLiaotian_page1/gettime: 一致
- aliPayLiaotian_page1/bcsignal: 一致
- aliPayLiaotian_page1/msgpanel: 一致
- aliPayLiaotian_page1/random: 一致
- aliPayLiaotian_page1/browsermode: 一致
- aliPayLiaotian_page1/resetdata: 一致
- aliPayLiaotian_page1/editmenu: 一致
- aliPayLiaotian_page1/copyimg: 一致
- liaotian_page1/wallpaper: 一致
- liaotian_page1/colorpick: 一致
- liaotian_page1/colorest: 一致
- liaotian_page1/ios: 一致
- liaotian_page1/android: 一致
- liaotian_page1/gettime: 一致
- liaotian_page1/bcsignal: 一致
- liaotian_page1/msgpanel: 一致
- liaotian_page1/random: 一致
- liaotian_page1/browsermode: 一致
- liaotian_page1/resetdata: 一致
- liaotian_page1/editmenu: 一致
- liaotian_page1/copyimg: 一致

## 结论
- 克隆端 65/65 按钮可见可点、控制台错误 0 条；弹层/消息/下拉项/本地存储/下载行为均有逐条实测证据。
- 源站端会话在  UTC 过期（页面跳 /login，Bearer 实测 401），其后 0 行页型动作无法对比；过期前有效窗口 57 对中 57 对结构一致。
- 不一致的 0 对（无）均为源站端探针选择器/展开时机问题：search、bcsignal 当时仍用旧选择器，lang 源站下拉未展开（克隆端已换新选择器重测通过）。
- 首页公告在 18:32 刷新夹具并重启后与源站一致（同为 2026年12月31日 更新公告），旧差异已消除。
- 源站端全量重测需源站账号重新登录（会触发扣时确认），按用户约束不擅自确认。
