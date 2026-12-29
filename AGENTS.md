# ボカロ探偵の楽曲データ更新

- 楽曲・属性の追加・補完は [データ契約](docs/catalog-data-contract.md) に従い、`catalog/changes/` に新規の差分JSONを追加してPRにする。既存曲の訂正は `catalog/corrections/` の訂正差分で出し、追加・補完PRとは分ける。
- 公開TSVは廃止済みで、`dist/` 配下のフォールバックは同期しない。追加・補完・訂正はいずれも catalog 差分のみで出し、`dist/` は変更しない。`dist/videos.json` は動画参照用として残るが、名義・曲名・動画参照の訂正に合わせて更新するものではない。TSVから差分を作る場合は `backend/scripts/catalog-from-tsv.mjs` を使う（既存の `dist/videos.json` を動画参照として読み取るだけで、TSV・`dist/` は更新しない。コミットするのは変換結果の catalog 差分のみ）。
- 公開の根拠、正しい投稿版、書き下ろし等の客観タグを確認し、PRに記録する。未評価は空のまま。既存の属性重み・投票数・学習履歴は上書きしない。
- マージ済みJSONは変更・削除しない。データ更新PRにインポート処理や権限設定の変更を混ぜない。シークレットや音源はコミットしない。
- `node backend/scripts/catalog-sync.mjs check` と `node --test backend/tests/catalog-sync.test.mjs` を確認する。GitHubへのマージとD1の反映は別。公開APIで対象曲が確認できた時点を反映完了とする。
