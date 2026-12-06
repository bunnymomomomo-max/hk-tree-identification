#!/usr/bin/env python3
"""
開發建置階段專用：
從香港發展局綠化網「二維碼樹木標籤」主頁收集各樹種子網頁連結，
實際抓取每個子網頁內容並嚴格依據頁面段落擷取：
- leafDesc（葉片特徵）：取自「辨認特徵」之「葉」
- flowerFruitDesc（花果與樹皮重點）：取自「辨認特徵」之「莖／樹皮／花／果／孢子葉球／種子／花期／果期」
- hkTip（香港辨識小貼士）：取自「植物趣聞」段落（優先包含香港／本港／生態／鑑別之條目）
若缺少對應段落或抓取失敗，嚴格標註為「不詳」，並保留 subpageUrl 供對照查核。

執行方式：python scripts/build_trees_data.py
"""

import html
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_FILE = ROOT_DIR / "trees-data.js"
IMAGES_DIR = ROOT_DIR / "images"
INDEX_URL = "https://www.greening.gov.hk/tc/community-outreach/qrcode-tree-labels/index.html"
USER_AGENT = "HKTreeIdentificationBuilder/1.0 (local offline educational web app)"
MISSING_TEXT = "不詳"
MAX_IMAGES = 5

TARGET_SPECIES = [
    {"id": "ficus-microcarpa", "zhName": "細葉榕", "enName": "Chinese Banyan", "scientificName": "Ficus microcarpa", "image": "./images/ficus-microcarpa.jpg"},
    {"id": "bauhinia-blakeana", "zhName": "洋紫荊", "enName": "Hong Kong Orchid Tree", "scientificName": "Bauhinia × blakeana", "image": "./images/bauhinia-blakeana.jpg"},
    {"id": "bauhinia-variegata", "zhName": "宮粉羊蹄甲", "enName": "Camel's Foot Tree", "scientificName": "Bauhinia variegata", "image": "./images/bauhinia-variegata.jpg"},
    {"id": "delonix-regia", "zhName": "鳳凰木", "enName": "Flame of the Forest", "scientificName": "Delonix regia", "image": "./images/delonix-regia.jpg"},
    {"id": "melaleuca-cajuputi", "zhName": "白千層", "enName": "Paper-bark Tree", "scientificName": "Melaleuca cajuputi subsp. cumingiana", "image": "./images/melaleuca-cajuputi.jpg"},
    {"id": "aleurites-moluccana", "zhName": "石栗", "enName": "Candlenut Tree", "scientificName": "Aleurites moluccana", "image": "./images/aleurites-moluccana.jpg"},
    {"id": "bombax-ceiba", "zhName": "木棉", "enName": "Cotton Tree", "scientificName": "Bombax ceiba", "image": "./images/bombax-ceiba.jpg"},
    {"id": "cinnamomum-camphora", "zhName": "樟", "enName": "Camphor Tree", "scientificName": "Cinnamomum camphora", "image": "./images/cinnamomum-camphora.jpg"},
    {"id": "acacia-confusa", "zhName": "台灣相思", "enName": "Acacia", "scientificName": "Acacia confusa", "image": "./images/acacia-confusa.jpg"},
    {"id": "araucaria-cunninghamii", "zhName": "南洋杉", "enName": "Hoop Pine", "scientificName": "Araucaria cunninghamii", "image": "./images/araucaria-cunninghamii.jpg"},
    {"id": "cleistocalyx-nervosum", "zhName": "水翁", "enName": "Water Banyan", "scientificName": "Cleistocalyx nervosum", "image": "./images/cleistocalyx-nervosum.jpg"},
    {"id": "hibiscus-tiliaceus", "zhName": "黃槿", "enName": "Sea Hibiscus", "scientificName": "Hibiscus tiliaceus", "image": "./images/hibiscus-tiliaceus.jpg"},
    {"id": "cinnamomum-burmannii", "zhName": "陰香", "enName": "Batavia Cinnamon", "scientificName": "Cinnamomum burmannii", "image": "./images/cinnamomum-burmannii.jpg"},
    {"id": "bischofia-javanica", "zhName": "秋楓", "enName": "Autumn Maple", "scientificName": "Bischofia javanica", "image": "./images/bischofia-javanica.jpg"},
    {"id": "lagerstroemia-speciosa", "zhName": "大花紫薇", "enName": "Queen's Crape Myrtle", "scientificName": "Lagerstroemia speciosa", "image": "./images/lagerstroemia-speciosa.jpg"},
    {"id": "jacaranda-mimosifolia", "zhName": "藍花楹", "enName": "Jacaranda", "scientificName": "Jacaranda mimosifolia", "image": "./images/jacaranda-mimosifolia.jpg"},
]


def fetch_html(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=25) as resp:
        return resp.read().decode("utf-8", errors="replace")


def clean_text(raw_html: str) -> str:
    txt = re.sub(r"<br\s*/?>", " ", raw_html, flags=re.IGNORECASE)
    txt = re.sub(r"<[^>]+>", "", txt)
    txt = html.unescape(txt).replace("\xa0", " ")
    return re.sub(r"\s+", " ", txt).strip()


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
        sci_text = clean_text(m.group(2))
        rest_cells = re.findall(r"<td[^>]*>(.*?)</td>", m.group(3), re.DOTALL | re.IGNORECASE)
        en_cell = clean_text(rest_cells[0]) if len(rest_cells) >= 1 else ""
        zh_cell = clean_text(rest_cells[1]) if len(rest_cells) >= 2 else ""
        fam_cell = clean_text(rest_cells[2]) if len(rest_cells) >= 3 else ""
        items.append({
            "url": urllib.parse.urljoin(INDEX_URL, href),
            "sci_raw": normalize_sci(sci_text),
            "en_raw": en_cell,
            "zh_raw": zh_cell,
            "family_raw": fam_cell,
        })
    return items


def find_matching_subpage(tree: dict, catalog: list[dict]) -> dict | None:
    target_sci = normalize_sci(tree["scientificName"])
    parts = target_sci.split(" ")
    binomial = " ".join(parts[:2]) if len(parts) >= 2 else target_sci

    for item in catalog:
        if item["sci_raw"].startswith(target_sci):
            return item
    for item in catalog:
        if item["sci_raw"].startswith(binomial):
            return item
    for item in catalog:
        zh_names = [z.strip() for z in re.split(r"[,，、]", item["zh_raw"]) if z.strip()]
        if tree["zhName"] in zh_names:
            return item
    return None


def extract_table_rows(section_html: str) -> list[tuple[str, str]]:
    rows = []
    for m in re.finditer(r"<tr[^>]*>\s*<th[^>]*>(.*?)</th>\s*<td[^>]*>(.*?)</td>\s*</tr>", section_html, re.DOTALL | re.IGNORECASE):
        k = clean_text(m.group(1))
        v = clean_text(m.group(2))
        if k and v:
            rows.append((k, v))
    return rows


def extract_subpage_fields(page_html: str) -> dict:
    # 科名
    fam_m = re.search(r"科名\s*[:：]\s*([^<\n]+)", page_html)
    family = clean_text(fam_m.group(1)) if fam_m else MISSING_TEXT

    # 辨認特徵區塊
    traits_m = re.search(r'<div id="divTraits">(.*?)</div>\s*</div>', page_html, re.DOTALL | re.IGNORECASE)
    traits_rows = extract_table_rows(traits_m.group(1)) if traits_m else []

    def pick_trait(*keys: str) -> str:
        parts = [v for k, v in traits_rows if k in keys]
        return " ".join(parts) if parts else MISSING_TEXT

    leaf = pick_trait("葉", "葉片")
    stem = pick_trait("莖", "樹皮")
    flower = pick_trait("花")
    fruit = pick_trait("果", "果實")
    seed = pick_trait("種子")

    fp = pick_trait("花期")
    frp = pick_trait("果期")
    if fp != MISSING_TEXT and frp != MISSING_TEXT:
        flowering_period = f"{fp}（果期：{frp}）"
    elif fp != MISSING_TEXT:
        flowering_period = fp
    elif frp != MISSING_TEXT:
        flowering_period = f"未記載花期（果期：{frp}）"
    else:
        flowering_period = MISSING_TEXT

    # 植物趣聞區塊
    anec_m = re.search(r'<div id="divAnecdotes">(.*?)</div>\s*</div>', page_html, re.DOTALL | re.IGNORECASE)
    anec_rows = extract_table_rows(anec_m.group(1)) if anec_m else []

    if anec_rows:
        hk_first = [f"【{k}】{v}" for k, v in anec_rows if any(w in k or w in v for w in ("香港", "本港", "生態", "鑑別", "辨別", "古樹"))]
        chosen_anec = hk_first[:2] if hk_first else [f"【{k}】{v}" for k, v in anec_rows[:2]]
        hk_tip = " ".join(chosen_anec)
    else:
        hk_tip = MISSING_TEXT

    return {
        "family": family or MISSING_TEXT,
        "leaf": leaf,
        "stem": stem,
        "flower": flower,
        "fruit": fruit,
        "seed": seed,
        "floweringPeriod": flowering_period,
        "hkTip": hk_tip,
    }


def main() -> int:
    print(f"正在讀取發展局目錄：{INDEX_URL}")
    index_html = fetch_html(INDEX_URL)
    catalog = collect_species_links(index_html)
    print(f"共收集到 {len(catalog)} 個樹種分頁連結\n")

    results = []
    for idx, tree in enumerate(TARGET_SPECIES, start=1):
        match = find_matching_subpage(tree, catalog)
        # 偵測本機 ./images/<id>-1.jpg ~ <id>-5.jpg 已下載的圖片，若尚無則預設 [<id>-1.jpg] 交由前端 SVG 佔位
        local_images = [
            f"./images/{tree['id']}-{n}.jpg"
            for n in range(1, MAX_IMAGES + 1)
            if (IMAGES_DIR / f"{tree['id']}-{n}.jpg").exists()
        ]
        if not local_images:
            local_images = [f"./images/{tree['id']}-1.jpg"]

        if not match:
            print(f"[MISS] [{idx:02d}/{len(TARGET_SPECIES):02d}] {tree['zhName']} -> 找不到分頁")
            results.append({
                "id": tree["id"],
                "zhName": tree["zhName"],
                "enName": tree["enName"],
                "scientificName": tree["scientificName"],
                "family": MISSING_TEXT,
                "images": local_images,
                "leaf": MISSING_TEXT,
                "stem": MISSING_TEXT,
                "flower": MISSING_TEXT,
                "fruit": MISSING_TEXT,
                "seed": MISSING_TEXT,
                "floweringPeriod": MISSING_TEXT,
                "hkTip": MISSING_TEXT,
                "subpageUrl": MISSING_TEXT,
            })
            continue

        sub_url = match["url"]
        try:
            page_html = fetch_html(sub_url)
            extracted = extract_subpage_fields(page_html)
            print(f"[OK]   [{idx:02d}/{len(TARGET_SPECIES):02d}] {tree['zhName']} <- {sub_url}")
            results.append({
                "id": tree["id"],
                "zhName": tree["zhName"],
                "enName": tree["enName"],
                "scientificName": tree["scientificName"],
                "family": extracted["family"],
                "images": local_images,
                "leaf": extracted["leaf"],
                "stem": extracted["stem"],
                "flower": extracted["flower"],
                "fruit": extracted["fruit"],
                "seed": extracted["seed"],
                "floweringPeriod": extracted["floweringPeriod"],
                "hkTip": extracted["hkTip"],
                "subpageUrl": sub_url,
            })
        except Exception as exc:
            print(f"[FAIL] [{idx:02d}/{len(TARGET_SPECIES):02d}] {tree['zhName']} ({sub_url}): {exc}")
            results.append({
                "id": tree["id"],
                "zhName": tree["zhName"],
                "enName": tree["enName"],
                "scientificName": tree["scientificName"],
                "family": match["family_raw"] or MISSING_TEXT,
                "images": local_images,
                "leaf": MISSING_TEXT,
                "stem": MISSING_TEXT,
                "flower": MISSING_TEXT,
                "fruit": MISSING_TEXT,
                "seed": MISSING_TEXT,
                "floweringPeriod": MISSING_TEXT,
                "hkTip": MISSING_TEXT,
                "subpageUrl": sub_url,
            })
        time.sleep(0.25)

    js_body = (
        "/**\n"
        " * 香港常見樹木辨識資料庫\n"
        " * 嚴格擷取自香港發展局綠化網「二維碼樹木標籤」各樹種分頁\n"
        " * 每筆資料皆保留 subpageUrl 供對照查核；若分頁缺少對應段落則標註「不詳」。\n"
        " */\n"
        "window.HK_TREES = "
        + json.dumps(results, ensure_ascii=False, indent=2)
        + ";\n"
    )
    OUT_FILE.write_text(js_body, encoding="utf-8")
    print(f"\n已產生：{OUT_FILE}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
