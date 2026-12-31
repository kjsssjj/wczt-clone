# wczt-clone

**旺财作图（wcztnew.com）前端静态站 + 自写 Node 后端的本地可运行复刻版，附带一整条对比审计 / 端到端验收工具链。**

> 仅供学习、研究、逆向工程方法交流使用。模板素材、前端资源版权归原站作者所有；本项目不提供任何业务服务，也不含任何源站账号、卡密或密钥。
>
> **许可**：`LICENSE` 的 MIT 仅覆盖自写后端（`server/`）、审计与工具脚本（`tools/`）及文档；`web/` 下的前端资源与模板素材版权归原站作者，随仓库仅作学习研究，不在授权范围内。

## 目录结构

```
web/      复刻的前端静态站（3132 文件），nginx 根目录
server/   Node 后端（端口 8788，仅监听 127.0.0.1）
  server.js        单文件服务：/tu/**、/api/** 响应夹具 + SM2/SM4 加解密 + 手机状态栏重绘
  fixtures/        源站 API 响应快照（脱敏后存 shape）
tools/    审计与验收脚本（cmp_* 对比、e2e_* 端到端、run_audit.sh 总入口）
audit/    审计产物：contract / 页面像素与文本 / 按钮 E2E / manifest 校验 / dogfood 报告
endpoints.md  接口契约说明（15 个 API 端点）
data/    （已忽略）模板图素材，体积过大不入库
net/     （已忽略）mitm 抓包与 OpenAPI 产物，含源站请求头，不入库
```

## 运行

```bash
# 后端
cd server && npm install && node server.js     # 监听 http://127.0.0.1:8788

# 前端（nginx 示例）
# root /opt/wczt-clone/web;  location /tu/ 与 /api/ 反代 127.0.0.1:8788
```

克隆端登录为本地夹具，任意账号口令均可登录（默认 `admin` / `12345678`），不访问源站。

## 审计工具链

```bash
bash tools/run_audit.sh                # 全量 13 步
bash tools/run_audit.sh --skip-render  # 跳过 212 页渲染
```

步骤：静态资源逐文件 sha256 对比 → 模板漂移 → 在线接口契约 same_shape → 212 页渲染像素/文本对比 →
按钮真实点击 E2E → lease/SM4 解密校验 → 汇总与 pytest 断言。全部 `rc=0` 即 `RUN PASS`。

结果报告见 `audit/compare/REPORT.md`、`audit/dogfood/REPORT.md`。

## 关键实现说明

- **接口契约**：夹具按源站响应 shape 生成，`refresh_contract.mjs` 用 SM2 解 `x-encrypted-key`
  得 SM4 key（注意 `sm-crypto` 的 `sm4` 会把字符串 key 当 hex 解析，需传 UTF-8 字节数组）再解二进制响应。
- **云端手机状态栏**：`/tu/menu/mobile-bar/render` 用 SVG 重绘 + `@resvg/resvg-js` 出 1206×171 PNG，
  按请求体缓存 64 条，异常回退 1×1 占位。
- **启动遮罩**：`web/assets/js/wc-boot-fix.js` 独立补丁，不改源站 bundle。
- **不伪造**：源站不存在的子应用（超级编辑器 / 以图搜模板）返回 501 JSON 友好降级，不做假数据。
- **保存图片**：无头 Chromium 下 `img.decode()` 不 resolve 属环境级问题，真实有头浏览器正常
  （见 `tools/headful_save.mjs`）。
