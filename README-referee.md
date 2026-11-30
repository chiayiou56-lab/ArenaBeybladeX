# A7 Arena 裁判工具

## 臨時比賽模式

- 主控開啟雲端，在 `battle01.html` 的 C 頁按「產生裁判碼」，比賽期間保持主控頁開啟。主控登入入口暫停使用。
- 主控點「分享裁判邀請／QR Code」，把專用邀請連結或 QR Code 分享給裁判，再另外提供 6 位數字裁判碼。裁判必須使用該邀請才能驗證裁判碼。
- 裁判可操作全部台的已分配場次。一場由第一位開打的裁判計分，確認勝者後主控自動處理晉級。需要更正結果時，由主控操作。
- D 頁建立決賽後，主控可逐場指定第 1～3 台或選擇「不分台」，再按「開放裁判計分」。裁判切到「決賽 D」即可判決；結果立即更新。D 頁公開查詢由主控另行開啟。
- 裁判碼自產生起 6 小時失效。主控台顯示台灣時間到期時刻，也能提前按「停用裁判碼」。重新整理主控頁後，請重新產生裁判碼並分享新邀請。
- 臨時裁判訊息和賽程先在瀏覽器加密再交由 Firebase 傳遞。現有主控資料仍沿用共用 Firebase 的讀寫規則。臨時模式需要目前的資料庫連線方式；正式收緊權限前請先停用臨時模式。

## 正式 Firebase 權限規劃（A7 Arena 與 Beytools）

1. 在共用的 Firebase 專案啟用 Authentication 的 Google 登入及「匿名」驗證，並授權 `arena-beybladex.vercel.app` 及 `ycybeytools.vercel.app`。匿名驗證只用於在背景區分裁判裝置。
2. 請兩邊的主控先各以 Google 登入一次，在 Authentication 的 Users 頁取得 UID。在即時資料庫的 `/a7ArenaAccess/<UID>` 設定 `"host"`；Beytools 管理者另在 `/beytoolsAccess/<UID>` 設定 `"host"`。
3. 先確認 A7 Arena 與 Beytools 正式頁的 Google 登入成功後，將 [共用資料庫規則](firebase-arena-referee-rules.json) 合併到正式規則。移除允許所有人讀寫的根層規則，並保留其他功能所需的子路徑規則。兩個公開賽程節點維持免登入讀取。
4. 切換後用三種身分驗證。主控可管理賽事，有效裁判碼只能查看 A7 Arena 淘汰賽並送出裁判指令，觀眾可讀公開賽程。確認舊碼於停用或換發時無法再送出指令。

Beytools 的 `tool1.html` 和 `tool5.html` 都支援 Google 登入。測試頁若填同一個 Firebase 資料庫，仍會使用原本的 `beybladeTournamentData` 路徑。要隔離測試資料，請保留其原本獨立的 Firebase 設定。

裁判頁依預設連接 A7 Arena 內建的 Firebase。若主控自行更換雲端設定，裁判頁也需要指向同一個 Firebase 專案。
