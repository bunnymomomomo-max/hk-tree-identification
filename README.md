# 香港常見樹木辨識（HK Tree Identification）

一個 **100% 離線可用** 的單頁式網頁應用程式（原生 HTML + CSS + JavaScript），協助認識香港市區與郊野常見樹木特徵。

## 特色
- **零外部依賴**：不載入任何外部字型、CDN 或 API，直接雙擊 `index.html` 即可在無網路環境使用。
- **抽認卡模式**：支援 3D 翻轉卡片、隱藏名稱盲測、隨機洗牌、鍵盤操作（`Space` 翻面、`←` / `→` 切換）與「已掌握／需複習」篩選。
- **四選一測驗模式**：提供「看特徵猜樹名」與「看樹名選特徵」，即時顯示辨識小貼士並記錄得分、答對率與最高連勝。
- **離線圖片防呆**：若 `./images/` 內某張照片尚未下載或遺失，網頁會自動顯示內建 SVG 植物插畫佔位圖。

## 檔案結構
- `index.html` — 主頁面
- `style.css` — 大自然配色與圓潤風格樣式表
- `trees-data.js` — 16 種香港常見樹木資料（參考香港發展局綠化網「二維碼樹木標籤」）
- `app.js` — 抽認卡、測驗與 `localStorage` 進度管理邏輯
- `images/` — 本機樹木照片資料夾
- `scripts/download_images.py` — 開發階段專用：從 Wikimedia Commons API 批次下載照片

## 補充或重新下載樹木照片（開發階段）
若您有安裝 Python 3，可於專案根目錄執行：

```bash
python scripts/download_images.py
```

若要強制重新下載全部照片：

```bash
python scripts/download_images.py --force
```

如欲手動替換某棵樹的照片，只需將新照片放入 `./images/` 並使用與 `trees-data.js` 中 `image` 欄位相同的檔名即可。
