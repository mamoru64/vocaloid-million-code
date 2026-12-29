# MILLION CODE backend (Cloudflare Workers + D1)

無料枠で動くバックエンド。曲目・属性・重みを D1 (SQLite) に永続化し、
動的な曲追加と、プレイ結果からの重み学習（アキネイター方式）を可能にする。

## データモデル

- `songs` — 曲目（producer+title ユニーク、動画情報つき）
- `attributes` — 属性定義（kind: voice/genre/mood/tag、将来 era 等も追加可）
- `song_attributes` — 曲×属性の重み weight -1..+1、confidence、votes。
  行がない = 未評価（空欄）と区別する
- `questions` — 質問文と属性の対応（将来の質問生成用）
- `plays` — プレイ結果と回答履歴（学習の根拠を全記録）

## API

| Method | Path | 認証 | 説明 |
|---|---|---|---|
| GET | /api/songs | - | 全曲＋属性重み |
| GET | /api/attributes | - | 属性定義＋曲数 |
| GET | /api/stats | - | 件数統計 |
| POST | /api/songs | admin | 曲追加（属性同時登録可） |
| PUT | /api/songs/:id/attributes | admin | 属性重みの追加・更新 |
| POST | /api/plays | - | 結果記録＋重み学習。負け時に `new_song` を渡すと未知曲を自動登録 |

admin 認証: `Authorization: Bearer <ADMIN_TOKEN>`

学習: 正解曲の属性重みは回答方向へ、外れた推測曲は逆方向へ、
学習率 0.05 で少しずつ動く（荒らし対策に小さく、全記録は plays に残る）。

## デプロイ（無料枠）

```sh
cd backend
npm install
npx wrangler login
npx wrangler d1 create vocaloid-million-code   # 出力の database_id を wrangler.toml に記入
npx wrangler d1 execute vocaloid-million-code --remote --file schema.sql
npm run import:sql                              # 既存3,000曲 -> import.sql
npx wrangler d1 execute vocaloid-million-code --remote --file import.sql
npx wrangler secret put ADMIN_TOKEN             # 管理トークンを設定
npx wrangler deploy
```

デプロイ後、`dist/config.js` の `MILLION_CODE_API` に Workers の URL を設定すると
フロントが API からデータを取得する。D1の日次上限到達時は午前9時ごろ（日本時間）の再訪を案内する。

## ローカル検証

```sh
node tests/api.test.mjs   # node:sqlite で D1 を代替し、実3,000曲 import から API・学習まで検証
npx wrangler dev --local  # 実 Workers 環境で確認する場合
```

## 今後の拡張案

- 属性 kind の追加（era、bpm帯、キー、公演歴、タイアップ等）と質問テンプレート生成
- フロントの推理エンジンが weight/confidence を対数尤度に直接使う
- 負け時の「あなたの曲を教えて」UI から POST /api/plays の new_song 連携
- 荒らし対策: plays のレート制限、重み更新の承認制、管理画面

## CI/CD（GitHub → Cloudflare）

- フロント（dist/）: Cloudflare Pages の Git 連携で main への push ごとに自動デプロイ
  （プロジェクト名 vocaloid-million-code、ビルドコマンドなし、出力ディレクトリ dist）
- バックエンド（backend/）: GitHub Actions（.github/workflows/deploy.yml）が
  main への push（backend/ 変更時）に wrangler deploy を実行。
  リポジトリ Secrets に CLOUDFLARE_API_TOKEN（Workers/D1 編集権限）と
  CLOUDFLARE_ACCOUNT_ID の登録が必要。

## ねぎの定期分析

ねぎ（AI）が定期的に収録曲を分析し、属性を増やす。
- `node backend/scripts/analysis-queue.mjs 30` で分析対象（属性が薄い曲・説明あり優先）を出す
- 分析結果を `[{song_id, attributes:[{kind,name,weight,confidence}]}]` のJSONにして
  `node backend/scripts/apply-analysis.mjs analysis.json` で反映
- 新しいtag属性は3曲以上に付くと自動で質問になる（engine.jsの動的タグ質問）
- 属性は内部数値（weight -1..1）、質問は定性的、が方針。評価指標は正答まで20問以内
