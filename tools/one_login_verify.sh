#!/bin/bash
# one_login_verify.sh — 只登录源站一次，然后一口气做完所有依赖源站会话的验证并刷新审计/报告
# 用法：bash /opt/wczt-clone/tools/one_login_verify.sh
# 前提：CDP 9422 的 Chrome 里开着 wcztnew.com 的 #/login 页签（账号密码已记住）
set -u
export CDP_PORT="${CDP_PORT:-9422}"   # relogin.js/dump_ls.js 通过 cdp.js 读这个
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
LOG=/opt/wczt-clone/audit/compare/run/one_login_${STAMP}.log
mkdir -p "$(dirname "$LOG")"
exec > >(tee -a "$LOG") 2>&1
say(){ echo "[$(date -u +%H:%M:%S)] == $*"; }

say "1/8 登录源站（relogin.js：点登录 → 确认扣时 → 过 Turnstile）"
cd /root/scan/wczt-8.5.5/tools && timeout 200 node relogin.js 2>&1 | tail -4

say "2/8 刷新会话缓存 + 导出冷备份 localStorage_full.json（600）"
cd /root/scan/wczt-8.5.5/tools/api_harvest && timeout 60 node -e "require('./session').refreshSession().then(s=>console.log('SESSION_OK ts='+s.ts)).catch(e=>{console.log('SESSION_FAIL '+e.message);process.exit(1)})"
[ $? -eq 0 ] || { say "会话未刷新，终止（未做任何后续步骤）"; exit 3; }
cd /root/scan/wczt-8.5.5/tools && timeout 60 node dump_ls.js

say "3/8 验活 session-check"
cd /root/scan/wczt-8.5.5/tools/api_harvest && timeout 40 node -e "const s=require('./session').loadSession();require('./api').httpReq('GET','/tu/auth/session-check',{headers:{Authorization:'Bearer '+s.bearer}}).then(r=>{console.log('SESSION_CHECK success='+(r.data&&r.data.success));process.exit(r.data&&r.data.success?0:4)})"
[ $? -eq 0 ] || { say "session-check 仍 401/失败，终止"; exit 4; }

say "4/8 实时模板漂移比对 + 夹具刷新"
cd /opt/wczt-clone/tools && timeout 300 node sync_tpl.mjs 2>&1 | tail -3
cd /opt/wczt-clone/tools && timeout 120 node refresh_fixtures.mjs --apply 2>&1 | tail -4
systemctl restart wczt-clone.service && sleep 3 && curl -s -o /dev/null -w "clone_home %{http_code}\n" https://wcz.zb-j.com/

say "5/8 按钮 E2E 双侧（4 个页型：gongshang/page6, zhifubao/page35, aliPayLiaotian_page1, liaotian/page1）"
cd /opt/wczt-clone/tools && timeout 900 env SIDES=clone,source PAGES=gongshang/page6,zhifubao/page35,aliPayLiaotian_page1,liaotian/page1 node e2e_buttons.mjs 2>&1 | tail -4

say "6/8 重算按钮对比汇总"
cd /opt/wczt-clone/tools && python3 buttons_summary.py 2>&1 | tail -6

say "7/8 全量审计（12 步，含 cmp_full / cmp_live / e2e_accept / manifest）"
cd /opt/wczt-clone/tools && bash run_audit.sh --skip-render 2>&1 | tail -20

say "8/8 关键结果"
cd /opt/wczt-clone/audit/compare && python3 - <<'PY'
import json
for f in ('tpl_sync_check.json','fixtures_refresh.json','assets_full.json'):
    try:
        d=json.load(open(f))
        if f=='tpl_sync_check.json': print('tpl_sync', {k:d.get(k) for k in ('degraded','source_leaves','local_leaves','new','changed_version','removed','missing_file','stale_file','tplFiles','path_leaves')})
        if f=='fixtures_refresh.json': print('fixtures', {k:d.get(k) for k in ('checked','same','diff','na','failed')} if isinstance(d,dict) else d)
        if f=='assets_full.json': print('assets', d.get('summary'), d.get('files'))
    except Exception as e: print(f,'ERR',e)
d=json.load(open('audit_run.json')); print('audit_run', d.get('at'), 'ok='+str(d.get('ok')), 'failed='+str(d.get('failed')))
try:
    s=json.load(open('buttons_e2e_summary.json')); print('buttons', json.dumps(s.get('agg') or s, ensure_ascii=False)[:400])
except Exception as e: print('buttons ERR', e)
PY
say "DONE log=$LOG"
