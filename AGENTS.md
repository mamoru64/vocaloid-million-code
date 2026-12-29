# ボカロ探偵の楽曲データ更新

- 楽曲・属性の追加は [データ契約](docs/catalog-data-contract.md) に従い、`catalog/changes/` に新規の v1 JSON を追加してPRにする。
- `dist/song-data.tsv` / `dist/videos.json` は静的フォールバック用。本番に載せる曲はJSONも必須。TSVから差分を作る場合は `backend/scripts/catalog-from-tsv.mjs` を使う。
- 公開の根拠、正しい投稿版、書き下ろし等の客観タグを確認し、PRに記録する。未評価は空のまま。既存の属性重み・投票数・学習履歴は上書きしない。
- マージ済みJSONは変更・削除しない。データ更新PRにインポート処理や権限設定の変更を混ぜない。シークレットや音源はコミットしない。
- `node backend/scripts/catalog-sync.mjs check` と `node --test backend/tests/catalog-sync.test.mjs` を確認する。GitHubへのマージとD1の反映は別。公開APIで対象曲が確認できた時点を反映完了とする。
