# A7 Arena 裁判工具

- 主控在 `battle01.html` 的 C 頁按「主控登入」。保持主控頁開啟並確認顯示「裁判接收中」。
- 裁判開啟 `referee.html`，使用已授權的 Google 帳號登入。頁面提供 QR Code 與複製／分享網址。
- 裁判可操作全部台的已分配場次。一場由第一位開打的裁判計分，確認勝者後主控自動處理晉級。需要更正結果時，由主控操作。

## Firebase 一次性設定

1. 在 A7 Arena 連接的 Firebase 專案啟用 Authentication 的 Google 登入，並在 Authorized domains 加入部署頁面的網域。
2. 請主控和裁判各登入一次。在 Authentication 的 Users 頁取得各自的 UID。使用 Firebase Console 在即時資料庫新增 `/a7ArenaAccess/<UID>`，值為 `"host"` 或 `"referee"`。
3. 將 [裁判權限規則](firebase-arena-referee-rules.json) 內的 `a7ArenaAccess` 和 `a7Arena` 規則合併到現有規則，保留 Beytools 使用的其他路徑。
4. 若目前資料庫根節點有允許所有人讀寫的規則，先將 Beytools 需要的權限移到其使用的節點，再移除根節點的寬鬆規則。Firebase 的父層授權會繼承到子層。裁判啟用前，請用裁判帳號確認只能讀取淘汰賽，不能寫入主控資料或直接改比分。

裁判頁依預設連接 A7 Arena 內建的 Firebase。若主控自行更換雲端設定，裁判頁也需要指向同一個 Firebase 專案。
