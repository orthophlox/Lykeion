"""Validate public source and bibliography links. Only probe known HTTPS providers."""
import argparse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPSConnection, HTTPException
import json
from pathlib import Path
from urllib.parse import urlsplit, quote

ROOT = Path(__file__).resolve().parents[1]
HOSTS = {"github.com", "raw.githubusercontent.com", "doi.org", "www.jstor.org", "www.perseus.tufts.edu",
         "www.cambridge.org", "academic.oup.com", "plato.stanford.edu", "books.google.com", "archive.org",
         "www.worldcat.org", "philpapers.org", "www.aladin.co.kr", "product.kyobobook.co.kr", "www.yes24.com"}


def inspect_link(url, online=False):
    try:
        u = urlsplit(url)
        if (not u.hostname or u.scheme != "https" or u.port not in (None, 443)
                or u.username is not None or any(c.isspace() or ord(c)<32 or c=="\\" for c in url)):
            return "invalid"
        if u.hostname not in HOSTS:
            return "manual"
        if not online:
            return "syntax-only"
        # Never follow redirects or send cookies. HEAD only, no downloads.
        client = HTTPSConnection(u.hostname, timeout=7)
        try:
            path = quote(u.path or "/", safe="/%:@-._~") + ("?" + quote(u.query, safe="&=;%:+,/?") if u.query else "")
            client.request("HEAD", path, headers={"User-Agent":"ExArchivO-LinkCheck/1.0"})
            status = client.getresponse().status
        finally:
            client.close()
        if status in (404,410):
            return "missing"
        if 300 <= status < 400:
            return "redirect"
        return "ok" if 200 <= status < 300 else f"review-{status}"
    except ValueError:
        return "invalid"
    except (OSError, HTTPException):
        return "unreachable"


def collect(root):
    result = defaultdict(list)
    data = root / "web/public/data"
    for work in json.loads((data / "index.json").read_text(encoding="utf-8")):
        result[work.get("source_url") or ""].append(work["slug"] + "/source")
    for folder in (data/"reading",root/"translations"):
        for path in sorted(folder.glob("*.json")):
            obj = json.loads(path.read_text(encoding="utf-8"))
            for section in ("translations","further","resources"):
                for i, row in enumerate(obj.get(section,[])):
                    if row.get("url"):
                        result[row["url"]].append(f"{path.relative_to(root)} / {section} / {i+1}")
    return result


def check(online):
    links = collect(ROOT)
    with ThreadPoolExecutor(max_workers=3) as pool:
        results = list(pool.map(lambda link: inspect_link(link, online), links))
    # Do not log credentials, query parameters or untrusted URL text.
    report = [{"status":status,"locations":links[url]} for url,status in zip(links,results)
              if status not in ("ok","syntax-only")]
    Path("reference-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(dict(Counter(results)))
    if online and "unreachable" in results and all(s in ("manual","unreachable") for s in results):
        raise SystemExit("외부 응답을 확인하지 못했습니다. 네트워크 상태를 확인하세요.")
    if any(s in ("invalid","missing") for s in results):
        raise SystemExit("확인이 필요한 주소가 있습니다. reference-report.json을 확인하세요.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--online", action="store_true")
    check(parser.parse_args().online)
