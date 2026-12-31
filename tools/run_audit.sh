#!/usr/bin/env bash
# run_audit.sh — 一键重跑 wcz.zb-j.com 全部审计步骤（cmp_*/e2e_*/sync_tpl/refresh_contract）
# 用法:
#   bash run_audit.sh              # 全量（含 212 页渲染，约 20 分钟）
#   bash run_audit.sh --skip-render  # 跳过 212 页渲染，复用已有 clone_render.jsonl（约 4 分钟）
#   bash run_audit.sh --offline      # 再跳过需要回源站网络的步骤（cmp_full / sync_tpl）
# 产物: audit/compare/run/<UTC时间>/{index.tsv,<step>.log} + audit/compare/audit_run.json
set -u
cd /opt/wczt-clone/tools || exit 1
SKIP_RENDER=0; OFFLINE=0
for a in "$@"; do
  case "$a" in
    --skip-render) SKIP_RENDER=1 ;;
    --offline) OFFLINE=1 ;;
    -h|--help) sed -n 2,8p "$0"; exit 0 ;;
    *) echo "unknown arg $a"; exit 2 ;;
  esac
done

TS=$(date -u +%Y%m%dT%H%M%SZ)
LOG=/opt/wczt-clone/audit/compare/run/$TS
mkdir -p "$LOG"
IDX="$LOG/index.tsv"; : > "$IDX"

run_step() {  # run_step <name> <required|optional> <tries> <cmd...>
  local name=$1 req=$2 tries=$3; shift 3
  local t0; t0=$(date +%s)
  local rc=1 try=1
  while [ "$try" -le "$tries" ]; do
    "$@" > "$LOG/$name.log" 2>&1
    rc=$?
    [ "$rc" = 0 ] && break
    try=$((try + 1))
    [ "$try" -le "$tries" ] && sleep 5
  done
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$name" "$rc" "$(( $(date +%s) - t0 ))" "$req" "$try/$tries" "$*" >> "$IDX"
  printf '[rc=%s] %-16s %4ss try=%s/%s\n' "$rc" "$name" "$(( $(date +%s) - t0 ))" "$try" "$tries"
  return 0
}

# ── 1. 静态资产全量比对（clone web 3101 文件 vs 源站同路径 sha256）
[ "$OFFLINE" = 0 ] && run_step cmp_full required 2 env THREADS=8 python3 cmp_full.py

# ── 2. 模板清单全量比对（源站分类树 6736 叶子 vs data/tpl）
if [ "$OFFLINE" = 0 ]; then
  if [ -f /root/scan/wczt-8.5.5/tools/api_harvest/.session.json ]; then
    run_step tpl_sync optional 3 node sync_tpl.mjs
  else
    printf 'tpl_sync\t-1\t0\toptional\t0/0\tskipped: no session.json\n' >> "$IDX"
  fi
fi

# ── 3. 实时页（源站登录页 + 克隆登录页/首页截图与请求清单）
run_step cmp_live optional 2 node cmp_live.mjs

# ── 4. 克隆端 212 页渲染（文本 + 截图）
if [ "$SKIP_RENDER" = 0 ]; then
  run_step pages_render required 1 node cmp_pages.mjs
else
  printf 'pages_render\t0\t0\tskipped\t0/0\t--skip-render\n' >> "$IDX"
fi

# ── 5. 文本相似度（原站 html #showImage 文本 vs 克隆渲染文本）
run_step cmp_text required 2 python3 cmp_text.py

# ── 6. 像素差聚合
run_step cmp_assemble required 2 python3 cmp_assemble.py

# ── 7. 汇总
run_step cmp_summary required 2 python3 cmp_summary.py

# ── 7b. 夹具新鲜度（server/fixtures 快照 vs 源站实时响应，只读比对）
if [ "$OFFLINE" = 0 ] && [ -f /root/scan/wczt-8.5.5/tools/api_harvest/.session.json ]; then
  run_step fixtures_refresh optional 2 node refresh_fixtures.mjs
fi

# ── 8. API 契约（克隆侧形状 + getVersionImagesBin 解密比对）
run_step contract required 2 node refresh_contract.mjs

# ── 9. E2E 验收（登录→分类→模板→编辑器→刷新保持）
run_step e2e_accept required 2 node e2e_accept.mjs

# ── 10. 租约链路（cache-access/checkVersion/7e15 命中）
run_step e2e_lease required 2 node e2e_lease.mjs

# ── 11. 页面功能按钮 E2E 对比汇总（跑过 e2e_buttons.mjs 才有 buttons_e2e.jsonl）
[ -f /opt/wczt-clone/audit/compare/buttons_e2e.jsonl ] && run_step buttons_summary optional 2 python3 buttons_summary.py

# ── 汇总成 audit_run.json
python3 - "$LOG" <<'PY'
import json, sys, os, time
log = sys.argv[1]
steps = {}
fail = []
for line in open(os.path.join(log, 'index.tsv')):
    name, rc, secs, req, tries, cmd = (line.rstrip('\n').split('\t') + ['']*6)[:6]
    rc = int(rc); secs = int(secs or 0)
    tail = ''
    p = os.path.join(log, name + '.log')
    if os.path.exists(p):
        lines = [l.rstrip() for l in open(p, errors='ignore').read().splitlines() if l.strip()]
        tail = '\n'.join(lines[-6:])[:1200]
    steps[name] = {'rc': rc, 'secs': secs, 'tries': tries, 'required': req != 'optional', 'cmd': cmd, 'tail': tail}
    if req != 'optional' and rc != 0:
        fail.append(name)
out = {'at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'log_dir': log,
       'ok': not fail, 'failed': fail, 'steps': steps}
json.dump(out, open('/opt/wczt-clone/audit/compare/audit_run.json', 'w'), ensure_ascii=False, indent=1)
print('RUN', 'PASS' if out['ok'] else 'FAIL', 'failed=' + ','.join(fail) if fail else '')
PY

# ── 12. 审计目录文件清单（manifest_audit.sha256）：在 audit_run.json 写完之后重算，
#        排除自身与 run/ 日志目录（日志随运行追加，纳入会让校验永远 FAILED）
cd /opt/wczt-clone/audit/compare && find . -type f ! -name manifest_audit.sha256 ! -path './run/*' -print0 | sort -z | xargs -0 sha256sum > manifest_audit.sha256
echo "[manifest] $(wc -l < manifest_audit.sha256) files"
