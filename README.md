# AI Novel Factory

繁體中文的小說製作流程指南。首頁把工作拆成四步：**市場選題 → 題材配額 → 故事規劃 → 逐章製作**。讀者反應用來決定是否續寫；介面不把人氣、模型評分或進度勾選當成實際成效。

## 啟動網站

需要 Node.js 22 以上，不用安裝套件。

```sh
npm start
```

開啟 <http://127.0.0.1:4173>。預覽伺服器只開放 `site/` 中明確列出的三個網頁檔案。要部署靜態網站，發布目錄設為 `site/`；也可以直接開啟 `site/index.html` 閱讀。

進度由使用者手動勾選，只保存在當前瀏覽器。網站不連模型、不啟動小說製作，也不讀取既有專案的語料或手稿。

## 目錄

| 位置 | 用途 |
| --- | --- |
| `site/` | 繁中流程網站 |
| `tools/selection_analysis.py` | 讀取使用者提供的榜單 CSV，分開整理榜位與付費牆訊號 |
| `tools/quota_analysis.py` | 根據標籤和使用者提供的掃描資料產生參考錨點 |
| `server.mjs`、`tests/` | 本機預覽與網站測試 |

兩支分析工具需要 Python 3.10+，不需第三方套件。請在原專案授權的運算主機執行；工具不含樣本語料，也不會自動抓取網站。

```sh
python3 tools/selection_analysis.py path/to/top30_master.csv --top 10
python3 tools/quota_analysis.py path/to/top30_master.csv path/to/scan '標籤一,標籤二' --out path/to/anchors.json
```

```sh
npm test
```

本倉庫只收網站與可獨立使用的分析工具；完整生成管線、語料、手稿、帳號和內部紀錄留在原工作區。網站整理依據原工作區的 `templates/market_pilot_prompt.md`，不把舊試點流水線包成通用一鍵生成工具。
