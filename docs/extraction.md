# 第一、二層抽取與驗收

研究紀錄採 novel-extraction@3。原版對照表的前 30 項如下。F01–F14 查 corpus、books[].sections、scan、cuts 與 windows。F15–F29 查 books[].book，F30 查各片段。欄位存在只證明程式能接收及檢查結構。文學判讀仍須獨立驗證。

| 編號 | 原版項目 | 位置及判準 |
|---|---|---|
| F01 | 書目、版本、平台、作者、連載狀態 | manifest → author / status / platform / version |
| F02 | 來源去重與正文對帳 | hash、bookId、excluded，重複不投票 |
| F03 | 全文、試閱、付費牆、缺章、簡介 | seen、coverage、wall、missing、complete |
| F04 | 檔案順序、自然章及無章標記切窗 | sections → chapter / window，batches 回組 |
| F05 | 場景切分與跨批承接 | cuts → kind / boundary，windows → scene |
| F06 | 段落原貌、換行來源與行級索引 | units → file / line / start / end，breaks 人工指定 |
| F07 | 按語言斷句、繁簡與混語檢查 | scripts、mixed、changes，僅單字安全表 |
| F08 | 詞頻、停用詞及區分詞 TF-IDF | terms → count / df / tfidf，stop |
| F09 | 詞彙豐富度、搭配與關鍵詞統計 | pairs、diversity.meanTTR100，短樣本 null |
| F10 | 句長分布、短長句、對話行與空行 | lengths、shortShare、longShare、dialogueLines、blankRatio |
| F11 | 代詞、稱呼、疲勞詞與語域 | speech、narration 的 pronouns / titles / fatigue，依引號近似 |
| F12 | 描寫密度、首次位置及章間分布 | explicitHits、explicitDensity、firstHot，僅找候選 |
| F13 | 全點分布、位置、分位與前中後形狀 | curves → values / distribution / percentiles / shape |
| F14 | 題材交集、回退及參考子集 | target、selection、selected、manifest.excluded |
| F15 | 單書累積理解與重新回查 | events → window → units，readEvidence 回讀，volumes 保留分批 |
| F16 | 全書梗概、主題、價值母題及結局 | synopsis、theme、values、motif、world、ending，缺尾留空 |
| F17 | 情節功能序列及因果骨架 | events.function、links 因果和先於，拒絕環 |
| F18 | 慾望、對立、協助與角色轉換 | arcs → volume / desire / opposition / helpers / changes |
| F19 | 故事時間、敘述次序、重述頻率 | order、time、original、frequency，重述另計 |
| F20 | 伏筆、揭露、回收與未解線索 | links 揭露及回收、unresolved、unresolvedConflicts |
| F21 | 人物成長、出場、別名與知情範圍 | people → aliases / timeline、growth、relationships |
| F22 | 情緒曲線與轉折 | emotions → narrator / characters / turn，reader 留空 |
| F23 | 前三章鉤子、衝突出現、登場及回報 | opening → conflict / debuts / returns / hook，章號缺口留空 |
| F24 | 逐章摘要、事件類型與位置 | cards.summary、events → section / kind / offset |
| F25 | 處境、關係、認知、情緒前後變化 | cards.axes → status / before / after / refs 或未判原因 |
| F26 | 爽點母題、強度、反轉及拖沓 | payoff.intensity 按影響範圍、reversal、drag |
| F27 | 章末鉤類型、懸念與次章承接 | hook.type 與 follow.timing，章距不明不猜 |
| F28 | 場景目標、行動反應、資訊與擴寫 | scenes.parts → goal / action / response / info / expansion |
| F29 | 對話歸屬、人物心聲、自由間接引語 | voices → speaker / kind / ref，可無法歸屬 |
| F30 | 視角、速度、語氣、句型、段落、距離、資訊 | windows.style 七軸，未見和未判分列 |

## 第三層單書零件

本節取代原版功能表的商業選題和關係篩選設計。目標是讓使用者選用不同作品中的文學特徵。原文證據僅用於分析和驗證，不將統計分布轉為寫作要求。

- F31–F35 保留人物、關係、世界規則、情節模組與節奏。分析開篇、轉折、銜接與收束。F03 的來源可見範圍只用來限制結局推斷。
- F36–F39 保留文體、句種、敘事速度與距離、聲音和段落推進。
- F40–F42 景物、感情、親密可共現。各自抽取材料與條件式寫法，再分開回查。景物連結感官、時空與行動。感情連結感受者、對象、成因與內外反差。親密連結互動階段、回應、界線與敘事功能。
- F43 記錄失敗模式、例外與適用範圍。使用者偏好和研究者推測各自保留。
- F44 只定位所分析的人物配對與關係弧。F45 只保存時點、親密、信任、權力與原文定位，不設額外資格或專項標記。沒有觀測值的時點不補零、不推定持平。跨書歸納留給第四層。

獨立驗證分別檢查欄位與回查鏈、獨立模型重讀、保留作品反例。評估寫作結果時以使用者明示條件逐項核對，另報文學品質、內容一致性與原創性。舊版選題與配額工具留作歷史資料，不接入創作流程。

### 實作及驗收位置

[parts.mjs](../site/parts.mjs) 的 spec 逐欄定義 F31–F43。每窗先做七面向和三種描寫初讀，另分三批核對文體、描寫與敘事結構。初讀與再讀共用上下文，分歧留在 disagreements，不當成獨立評分。A 區材料每欄可明示未知，B 區記情境、選擇、理由、可能讀感、例外、辨別問題與反例定位，無法歸納時 rule 為 null。C 區分開檢查結構、支持和反例。未見及未判各留理由。

| 功能 | 驗收重點 |
|---|---|
| F31 人物 | 一人一項，成長和動機由事件回查 |
| F32 關係 | 兩人一項，人物組與抽象關係分開 |
| F33 世界 | 制度、限制、代價、例外與留白 |
| F34 情節 | 觸發至回報，分開可遷移與專屬部分 |
| F35 節奏 | 開篇、落差、銜接、收束 |
| F36 文體 | 文學解釋另存，計量取自第一層 |
| F37 句種 | 五類行型與章級、跨章短句連段，同境異式並存 |
| F38 速度 | 五模式，時距、快慢、跳躍標記 |
| F39 聲音 | 指稱、動作、語氣及段落對照 |
| F40 景物 | 空間或可感知線索，四通道按原檔行合併 |
| F41 感情 | 情緒觸發或階段，允許對象及原因未知 |
| F42 親密 | 區分回應、界線與權力，同句多筆只計一次涵蓋 |
| F43 邊界 | 明示與假設分開，無讀者證據不推估反應 |
| F44 配對 | 候選事件直接關聯兩人，拒絕自身、反向重複與錯配 |
| F45 觀測 | 三軸各自引用，保留零值，無觀測不補值 |

[空間標註](https://aclanthology.org/2025.law-1.26/) 和 [REMAN](https://aclanthology.org/C18-1114/) 啟發感知狀態和情緒角色的分拆。[人物互動](https://aclanthology.org/2024.nlp4dh-1.45/) 與[動態人物關係](https://aclanthology.org/N16-1180/) 啟發逐對追蹤。三軸數字為本專案估計，未由上述研究校準。每窗 intimacy 取親密峰值、trust 為窗末信任、power 按決策主導方向，0 為 B、100 為 A，50 須有均衡依據。不同於等長視窗，這裡使用第一層場景片段，長場景可有多點。不能直接與舊曲線混算。第二層漏掉人物或關係會影響配對召回。

研究 JSON 的 books[].windows[].parts 逐窗保存材料，books[].parts.index 以功能、窗號和項次回查。bySubject、bySection、byScene、byArc 連結人物、章窗、場景及有事件交集的弧。cards 依同類及人物排序，每批最多 36 項，逐項驗證未遺漏或重複。跨批仍可能漏掉反例。第四層接收 7 個原有面向及 13 類零件，每項材料移除人物代號與反例位置後再比較。三軸點留在研究紀錄，跨書曲線另屬 F46。

[materials.mjs](../site/materials.mjs) 依原版行型閾值，行首引號且至多 16 字為短對白，其他對話為對白行。敘述按 60、120 字切三類。短對白與短敘述計連段。跳過空行、已辨認章題。statistics 另記感官通道、速度、同境句式與階段次序。lexical 使用本機詞表重算逐節非重疊字串次數，字形另列。選填檔只讀取 Z/B/F、L1/L2/L3 詞表，未提供則無該表的數字。density 分列第一層每千字詞表命中與第三層引用單位字元占比，不等同原版語料的標題分類或語意強度。

## 方法與可重現性

- [Detecting Scenes in Fiction](https://aclanthology.org/2021.eacl-main.276/) 啟發場景和非場景的分離。原文以 UTF-16 半開區間回讀，行號從一開始。句界按 Intl.Segmenter，保留斷行片段及未定邊界。句子極長時可跨傳輸批。未能從純文字推知作者分段意圖。語言預設含漢字選繁中，否則英文，混語應指定語言。
- 同語言、入選且去重的作品構成對照。TF-IDF 使用去停用詞後的相對詞頻乘 ln(書數/含詞書數)。搭配是句內相鄰詞對。每百詞計不重疊 TTR，再平均完整區塊。繁簡對照表不改原文。應另記執行環境的 ICU 版本。句長短長門檻為中日文 ≤15、>25 字，其他 ≤6、>18 詞。曲線按區段中點分三組取中位。章和窗比較須另分層。
- [BOOKSUM](https://aclanthology.org/2022.findings-emnlp.488/) 啟發分層摘要。原始事件與章卡分存。全書事件與章卡合計逾 180,000 位元組時按章分組，保留每組結果，再用摘要、首尾事件、摘要和主題引用、鉤子、伏筆及計畫傳聞整合。壓縮會漏跨組細節。單一超長章、大人物表或合併後仍可能超過 1 MiB 或模型上限，失敗時保留分頁內已通過步驟。
- [Literary Event Detection](https://aclanthology.org/P19-1353/) 啟發區分被提及和已發生。六種狀態與時間圖是專案擴充。證實另建邊，保留初始計畫。首章按明確章號定位，無數字的全標題書依出現順序。結局必須同時聲明全文、完結、無牆，且無已知缺章。無法從文本證明未申報的缺頁。
- [BOOKCOREF](https://aclanthology.org/2025.acl-long.1197/) 啟發全書人物代號和提及鏈。代號沿用由模型判定，每次提及核對原字及位置，保留當時知情和角色。代號相同不能證明人物相同。
- [LiSCU](https://aclanthology.org/2021.findings-emnlp.150/) 啟發 maskedRoles，遮蔽姓名、別名與代號後以同書同角色職能作干擾，只交 question 給核對者，可棄判。此為內部診斷。[Topic Confusion](https://aclanthology.org/2021.findings-emnlp.359/) 提醒題材和作者可能混淆，缺共同題材時禁止推廣為類型。尚未執行交叉實驗。

## 獨立驗證

先以 [audit.mjs](../tools/audit.mjs) 的 isolate(devManifest, heldOutManifest) 排除同作者、書號和正文重疊。無法確認作者或書號則不納入此測試。再以 audit(layer, work, savedBook, review) 分層回讀。work 是含 files 的匯入作品，savedBook 是研究 JSON 的對應書。review 是另行提供的獨立模型函式，接收 task、source、claim、layer，回傳 status（支持、反駁或未判）、reason 和原文 quote。除未判外逐字核對引文。回讀只查已抽出的主張和切分，不能據此估計所有漏抽率。保留作品需按書報反例與未判。未執行真模型或保留作品試驗。

```sh
node --test tests/corpus.test.mjs
node --test tests/narrative.test.mjs
node --test tests/parts.test.mjs
node --test tests/descriptions.test.mjs
node --test tests/relationships.test.mjs
node --test --test-name-pattern='^L[12] ' tests/extraction.test.mjs
npm test
```
