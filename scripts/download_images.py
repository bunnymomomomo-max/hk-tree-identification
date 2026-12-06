#!/usr/bin/env python3
"""
開發建置階段專用：
從香港發展局綠化網「二維碼樹木標籤」頁面收集各樹種分頁連結，
檢查各分頁中屬於 greening.gov.hk 的樹木圖片（每種最多 5 張），
並依序下載至 ./images/<id>-1.jpg ~ <id>-5.jpg。
若某樹種分頁不足 5 張或沒有圖片，絕不向其他外部網站抓圖，網頁端將以本機 SVG 佔位圖備案。

執行方式：python scripts/download_images.py [--force]
"""

import argparse
import html
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_FILE = ROOT_DIR / "trees-data.js"
IMAGES_DIR = ROOT_DIR / "images"

INDEX_URL = "https://www.greening.gov.hk/tc/community-outreach/qrcode-tree-labels/index.html"
ALLOWED_HOST = "www.greening.gov.hk"
USER_AGENT = "HKTreeIdentificationBuilder/1.0 (local offline educational web app)"
MAX_IMAGES_PER_TREE = 5
IMAGE_EXTS = (".jpg", ".jpeg", ".png", ".webp")


def parse_trees_data(js_path: Path) -> list[dict]:
    """從 trees-data.js 解析樹木的 id、zhName、scientificName。"""
    text = js_path.read_text(encoding="utf-8")
    entries = []
    block_pattern = re.compile(r"\{[^{}]*?\"id\"\s*:\s*\"([^\"]+)\"[^{}]*?\}", re.DOTALL)
    for match in block_pattern.finditer(text):
        block = match.group(0)
        id_m = re.search(r'"id"\s*:\s*"([^"]+)"', block)
        zh_m = re.search(r'"zhName"\s*:\s*"([^"]+)"', block)
        sci_m = re.search(r'"scientificName"\s*:\s*"([^"]+)"', block)
        if id_m and sci_m:
            entries.append({
                "id": id_m.group(1),
                "zhName": zh_m.group(1) if zh_m else id_m.group(1),
                "scientificName": sci_m.group(1),
            })
    return entries


def fetch_html(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=25) as resp:
        return resp.read().decode("utf-8", errors="replace")


def normalize_sci(name: str) -> str:
    s = html.unescape(name).lower().strip().replace("×", "x")
    return re.sub(r"\s+", " ", s)


def collect_species_links(index_html: str) -> list[dict]:
    items = []
    row_pattern = re.compile(
        r'<tr[^>]*>.*?<a[^>]+href="(/tc/community-outreach/qrcode-tree-labels/index_id_\d+\.html)"[^>]*>(.*?)</a>(.*?)</tr>',
        re.DOTALL | re.IGNORECASE,
    )
    for m in row_pattern.finditer(index_html):
        href = m.group(1)
        anchor_inner = re.sub(r"<[^>]+>", " ", m.group(2))
        rest_cells = re.findall(r"<td[^>]*>(.*?)</td>", m.group(3), re.DOTALL | re.IGNORECASE)
        zh_cell = re.sub(r"<[^>]+>", " ", rest_cells[1]) if len(rest_cells) >= 2 else ""
        items.append({
            "url": urllib.parse.urljoin(INDEX_URL, href),
            "sci_raw": normalize_sci(anchor_inner),
            "zh_raw": html.unescape(zh_cell).strip(),
        })
    return items


def find_matching_subpage(tree: dict, catalog: list[dict]) -> str | None:
    target_sci = normalize_sci(tree["scientificName"])
    parts = target_sci.split(" ")
    binomial = " ".join(parts[:2]) if len(parts) >= 2 else target_sci

    for item in catalog:
        if item["sci_raw"].startswith(target_sci):
            return item["url"]
    for item in catalog:
        if item["sci_raw"].startswith(binomial):
            return item["url"]
    zh_target = tree["zhName"].strip()
    for item in catalog:
        zh_names = [z.strip() for z in re.split(r"[,，、]", item["zh_raw"]) if z.strip()]
        if zh_target in zh_names:
            return item["url"]
    return None


def extract_greening_images(page_html: str, page_url: str, limit: int = MAX_IMAGES_PER_TREE) -> list[str]:
    """
    從樹種分頁擷取最多 limit 張屬於 greening.gov.hk 的樹木圖片 URL。
    優先從圖庫 <div class="gallery"> 選取高畫質原圖（排除縮圖 /t_ 重複項）。
    """
    candidates = []
    seen_stems = set()

    attr_matches = re.findall(r'(?:href|src)\s*=\s*"([^"]+)"', page_html, re.IGNORECASE)
    for raw in attr_matches:
        low = raw.lower().split("?")[0]
        if not low.endswith(IMAGE_EXTS):
            continue
        if "/filemanager/greening/treeant/" not in low and "/filemanager/greening/common/tree-species/" not in low:
            continue

        abs_url = urllib.parse.urljoin(page_url, raw)
        parsed = urllib.parse.urlparse(abs_url)
        if parsed.netloc.lower() != ALLOWED_HOST:
            continue

        # 避免同時選入同一張圖的縮圖 (/t_xxx.jpg) 與原圖 (/xxx.jpg)
        filename = Path(parsed.path).name.lower()
        stem_norm = filename[2:] if filename.startswith("t_") else filename
        if stem_norm in seen_stems:
            continue
        seen_stems.add(stem_norm)
        candidates.append(abs_url)

    def priority_key(url: str) -> tuple[int, int, int]:
        low = url.lower()
        is_treeant = 0 if "/treeant/" in low else 1
        is_fullsize = 0 if "/t_" not in low else 1
        if "overview" in low:
            order = 0
        elif "leaf" in low:
            order = 1
        elif "flower" in low:
            order = 2
        elif "fruit" in low:
            order = 3
        elif "trunk" in low or "bark" in low:
            order = 4
        else:
            order = 5
        return (is_treeant, is_fullsize, order)

    candidates.sort(key=priority_key)
    return candidates[:limit]


def download_image(url: str, dest: Path) -> None:
    parsed = urllib.parse.urlparse(url)
    if parsed.netloc.lower() != ALLOWED_HOST:
        raise ValueError(f"拒絕非 {ALLOWED_HOST} 的圖片來源：{url}")
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read()
    if len(data) < 512:
        raise ValueError("下載檔案過小，可能非有效圖片")
    dest.write_bytes(data)


def main() -> int:
    parser = argparse.ArgumentParser(description="Download up to 5 HK tree photos per species from greening.gov.hk.")
    parser.add_argument("--force", action="store_true", help="Re-download even if files already exist.")
    args = parser.parse_args()

    if not DATA_FILE.exists():
        print(f"[ERROR] 找不到資料檔案：{DATA_FILE}", file=sys.stderr)
        return 1

    IMAGES_DIR.mkdir(parents=True, exist_ok=True)
    trees = parse_trees_data(DATA_FILE)
    if not trees:
        print("[ERROR] 無法從 trees-data.js 解析出任何樹木資料。", file=sys.stderr)
        return 1

    print(f"正在讀取發展局綠化網目錄：{INDEX_URL}")
    index_html = fetch_html(INDEX_URL)
    catalog = collect_species_links(index_html)
    print(f"共收集到 {len(catalog)} 個樹種分頁連結，每種最多下載 {MAX_IMAGES_PER_TREE} 張圖片...\n")

    summary = []
    for idx, tree in enumerate(trees, start=1):
        subpage_url = find_matching_subpage(tree, catalog)
        label = f"[{idx:02d}/{len(trees):02d}] {tree['zhName']} ({tree['scientificName']})"

        if not subpage_url:
            print(f"[SVG]  {label} -> 目錄找不到對應分頁（改用本機 SVG 佔位圖）")
            summary.append((tree["zhName"], 0, "找不到分頁"))
            continue

        try:
            page_html = fetch_html(subpage_url)
            img_urls = extract_greening_images(page_html, subpage_url, MAX_IMAGES_PER_TREE)
            if not img_urls:
                print(f"[SVG]  {label} -> 分頁無 greening.gov.hk 圖片（改用本機 SVG 佔位圖）")
                summary.append((tree["zhName"], 0, "分頁無圖片"))
                continue

            saved_count = 0
            for num, img_url in enumerate(img_urls, start=1):
                dest_path = IMAGES_DIR / f"{tree['id']}-{num}.jpg"
                if dest_path.exists() and dest_path.stat().st_size > 0 and not args.force:
                    saved_count += 1
                    continue
                download_image(img_url, dest_path)
                saved_count += 1
                time.sleep(0.15)

            print(f"[OK]   {label} -> 共 {saved_count} 張 ({tree['id']}-1.jpg ~ {tree['id']}-{saved_count}.jpg)")
            summary.append((tree["zhName"], saved_count, subpage_url))
        except Exception as exc:
            print(f"[FAIL] {label} -> 失敗 ({exc})")
            summary.append((tree["zhName"], 0, str(exc)))

        time.sleep(0.25)

    print("\n" + "=" * 60)
    print("發展局 greening.gov.hk 多圖下載報表")
    print("=" * 60)
    for zh, cnt, note in summary:
        status = f"{cnt} 張" if cnt > 0 else "0 張（SVG 佔位圖）"
        print(f"  {zh}: {status} | {note}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
