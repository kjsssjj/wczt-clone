#!/usr/bin/env python3
"""第 1 步：补全 wcztnew.com 前端静态资产（公开资源，不需要登录）。

用法:
  python3 /opt/wczt-clone/collect_assets.py [--force] [--all-html]

输出:
  /opt/wczt-clone/web/...   (按 URL 路径落盘)
  /opt/wczt-clone/assets_report.json
"""
import json, os, re, sys, time
from urllib.parse import urljoin, urlparse
import concurrent.futures as cf
import requests

BASE = "https://wcztnew.com"
ROOT = "/opt/wczt-clone/web"
REPORT = "/opt/wczt-clone/assets_report.json"
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
HEADERS = {"User-Agent": UA, "Referer": BASE + "/", "Accept": "*/*"}
FORCE = "--force" in sys.argv

sess = requests.Session()
sess.headers.update(HEADERS)

seen = {}
queue = []
lock = __import__("threading").Lock()


def local_path(path: str) -> str:
    p = urlparse(path)
    rel = p.path if not p.scheme else (p.path or "/")
    rel = rel.lstrip("/")
    if rel.endswith("/") or rel == "":
        rel += "index.html"
    return os.path.join(ROOT, rel)


def fetch(url: str, retries=3):
    for i in range(retries):
        try:
            r = sess.get(url, timeout=40)
            if r.status_code == 200:
                return r.content
            if r.status_code == 404:
                return None
        except Exception:
            pass
        time.sleep(1 + i)
    return None


def enqueue(path: str):
    if not path:
        return
    if path.startswith(("data:", "blob:", "javascript:", "mailto:", "#")):
        return
    if path.startswith("//"):
        path = "https:" + path
    url = urljoin(BASE + "/", path)
    u = urlparse(url)
    if u.netloc not in ("wcztnew.com", "www.wcztnew.com"):
        return  # 外链不抓
    p = u.path
    if not p or p == "/":
        p = "/index.html"
    with lock:
        if p in seen or "?" in p:
            if p in seen:
                return
        if p in seen:
            return
        seen[p] = "queued"
    queue.append(p)


def refs_from_html(text: str):
    out = set()
    # importmap 里的真实文件名
    for m in re.finditer(r'<script[^>]*type="importmap"[^>]*>(.*?)</script>', text, re.S):
        try:
            data = json.loads(m.group(1))
            for v in data.get("imports", {}).values():
                out.add(v)
        except Exception:
            pass
    for m in re.finditer(r'(?:src|href)\s*=\s*["\']([^"\']+)["\']', text):
        out.add(m.group(1).strip())
    for m in re.finditer(r'url\(\s*["\']?([^"\')]+)["\']?\s*\)', text):
        out.add(m.group(1).strip())
    for m in re.finditer(r'["\'](\.?/?assets/[A-Za-z0-9_./-]+\.(?:js|css|png|jpe?g|svg|webp|gif|ico|woff2?|ttf|eot|json))["\']', text):
        out.add(m.group(1))
    for m in re.finditer(r'["\'](\.?/?brand/[A-Za-z0-9_./-]+)["\']', text):
        out.add(m.group(1))
    return out


def refs_from_css(text: str):
    out = set()
    for m in re.finditer(r'url\(\s*["\']?([^"\')]+)["\']?\s*\)', text):
        out.add(m.group(1).strip())
    for m in re.finditer(r'@import\s+(?:url\()?["\']([^"\']+)["\']', text):
        out.add(m.group(1).strip())
    return out


def refs_from_js(path: str, text: str):
    out = set()
    for m in re.finditer(r'["\']((?:/|\./|\.\./)?assets/[A-Za-z0-9_./-]+\.(?:js|css|png|jpe?g|svg|webp|gif|ico|woff2?|ttf|eot|json|html))["\']', text):
        out.add(m.group(1))
    for m in re.finditer(r'["\']((?:/|\./)?brand/[A-Za-z0-9_./-]+)["\']', text):
        out.add(m.group(1))
    # 相对引用的 chunk（importmap 重写前的逻辑名，如 "./Base64UploadImage-22d3d67a.js" 或 "../css/x.css"）
    for m in re.finditer(r'["\']((?:\.\.?/)?(?:[A-Za-z0-9_$.-]+/)*[A-Za-z0-9_$.-]+\.(?:js|css))["\']', text):
        name = m.group(1)
        if name.startswith(("http", "//", "data:")):
            continue
        out.add(urljoin(path, name))
    return out


def process_html(path, text):
    for r in refs_from_html(text):
        enqueue(urljoin(path, r) if not r.startswith("/") else r)


def process_css(path, text):
    for r in refs_from_css(text):
        if r.startswith("data:"):
            continue
        enqueue(urljoin(path, r) if not r.startswith("/") else r)


def process_js(path, text):
    for r in refs_from_js(path, text):
        enqueue(r if not r.startswith("/") else r)


def parse_listing(path, text):
    # 若返回的是目录列表则抓里面的链接
    for m in re.finditer(r'href="([^"]+)"', text):
        enqueue(urljoin(path, m.group(1)))


def main():
    os.makedirs(ROOT, exist_ok=True)
    # 1. 首页
    body = fetch(BASE + "/")
    if not body:
        print("FAIL fetch index")
        sys.exit(1)
    idx_txt = body.decode("utf-8", "replace")
    os.makedirs(ROOT, exist_ok=True)
    open(os.path.join(ROOT, "index.html"), "wb").write(body)
    seen["/index.html"] = "ok"
    process_html("/index.html", idx_txt)
    # 额外入口页
    for extra in ("/welcome.html", "/templates.html", "/assets/login-device/frame-eaea4ca206bc.html"):
        p = extra
        if p not in seen:
            seen[p] = "queued"
            queue.append(p)

    fetched = 1
    errors = []
    done = 0
    # 广度优先，批量并发
    while queue:
        batch = queue[:24]
        del queue[:24]

        def work(p):
            body = fetch(BASE + p)
            if body is None:
                return p, None
            lp = local_path(p)
            os.makedirs(os.path.dirname(lp), exist_ok=True)
            if FORCE or not os.path.exists(lp) or os.path.getsize(lp) != len(body):
                open(lp, "wb").write(body)
            return p, body

        with cf.ThreadPoolExecutor(max_workers=8) as ex:
            for p, body in ex.map(work, batch):
                done += 1
                if body is None:
                    with lock:
                        seen[p] = "err"
                        errors.append(p)
                    continue
                with lock:
                    seen[p] = "ok"
                    fetched += 1
                low = p.lower()
                txt = None
                if low.endswith((".html", "/")):
                    txt = body.decode("utf-8", "replace")
                    process_html(p, txt)
                elif low.endswith(".css"):
                    txt = body.decode("utf-8", "replace")
                    process_css(p, txt)
                elif low.endswith(".js"):
                    txt = body.decode("utf-8", "replace")
                    process_js(p, txt)
                elif low.endswith(".webmanifest") or low.endswith(".json"):
                    try:
                        j = body.decode("utf-8", "replace")
                        for m in re.finditer(r'["\']([^"\']+\.(?:png|svg|ico|jpg|jpeg|webp))["\']', j):
                            enqueue(urljoin(p, m.group(1)))
                    except Exception:
                        pass
        if done % 60 == 0:
            print(f"progress done={done} queued={len(queue)} ok={fetched} err={len(errors)}", flush=True)

    ok = sum(1 for v in seen.values() if v == "ok")
    total_bytes = 0
    for root, _, files in os.walk(ROOT):
        for f in files:
            total_bytes += os.path.getsize(os.path.join(root, f))
    rep = {
        "when": time.strftime("%Y-%m-%d %H:%M:%S"),
        "ok": ok,
        "err": len(errors),
        "errors": errors[:50],
        "total_mb": round(total_bytes / 1e6, 1),
        "types": {},
    }
    for p, st in seen.items():
        if st == "ok":
            ext = os.path.splitext(p)[1] or "(none)"
            rep["types"][ext] = rep["types"].get(ext, 0) + 1
    json.dump(rep, open(REPORT, "w"), ensure_ascii=False, indent=1)
    print(json.dumps({k: v for k, v in rep.items() if k != "errors"}, ensure_ascii=False))
    if errors:
        print("errors:", errors[:20])


if __name__ == "__main__":
    main()
