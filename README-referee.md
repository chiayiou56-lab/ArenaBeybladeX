# A7 Arena 裁判工具

- 主控在 `battle01.html` 的 C 頁按「主控登入」。保持主控頁開啟並確認顯示「裁判接收中」。
- 裁判開啟 `referee.html`，使用已授權的 Google 帳號登入。頁面提供 QR Code 與複製／分享網址。
- 裁判可操作全部台的已分配場次。一場由第一位開打的裁判計分，確認勝者後主控自動處理晉級。需要更正結果時，由主控操作。

## Firebase 一次性設定（A7 Arena 與 Beytools）

1. 在共用的 Firebase 專案啟用 Authentication 的 Google 登入，並授權 `arena-beybladex.vercel.app` 及 `ycybeytools.vercel.app`。
2. 請主控和裁判各登入一次，在 Authentication 的 Users 頁取得各自的 UID。在即時資料庫的 `/a7ArenaAccess/<UID>` 設定 `"host"` 或 `"referee"`；Beytools 管理者另在 `/beytoolsAccess/<UID>` 設定 `"host"`。
3. 先確認 A7 Arena 與 Beytools 正式頁的 Google 登入成功後，將 [共用資料庫規則](firebase-arena-referee-rules.json) 合併到正式規則。移除允許所有人讀寫的根層規則，並保留其他功能所需的子路徑規則。兩個公開賽程節點維持免登入讀取。
4. 切換後用三種身分驗證。主控可管理賽事，裁判可查看 A7 Arena 淘汰賽並送出裁判指令，觀眾可讀公開賽程。

Beytools 的 `tool1.html` 和 `tool5.html` 都支援 Google 登入。測試頁若填同一個 Firebase 資料庫，仍會使用原本的 `beybladeTournamentData` 路徑。要隔離測試資料，請保留其原本獨立的 Firebase 設定。

裁判頁依預設連接 A7 Arena 內建的 Firebase。若主控自行更換雲端設定，裁判頁也需要指向同一個 Firebase 專案。
