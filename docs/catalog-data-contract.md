# 楽曲データの契約 v1

本番の正本は Cloudflare D1。GitHubの `catalog/changes/YYYY-MM-DD-名前.json` はレビュー可能な**追加・補完差分**。静的版の `dist/song-data.tsv` と `dist/videos.json` はフォールバック用で、それだけを変更しても本番D1は更新されない。トークン、音源、歌詞、未公開情報はコミットしない。

## 入力例

```json
{
  "version": 1,
  "id": "2026-12-26-example",
  "songs": [{
    "producer": "サンプル作者",
    "title": "サンプル曲",
    "year": 2026,
    "clue": "公開資料をもとにした短い手がかり",
    "video": {
      "provider": "nico",
      "id": "sm12345678",
      "source": "https://www.nicovideo.jp/watch/sm12345678"
    },
    "attributes": [
      {"kind":"voice","name":"ミク","weight":1,"confidence":1},
      {"kind":"tag","name":"プロセカ書下ろし","weight":1,"confidence":0.95}
    ]
  }]
}
```

- ファイル名と id を一致させる。1件以上100件以下。作者＋曲名がD1の曲キー。表記違いは要レビュー。同名別曲は作者で区別する。カバーや別歌唱版との関係はPRに記載し、クレジットと動画が一致するものを登録。
- 年は整数。既存の収録方針に沿った初出・投稿年を使い、異なる場合はPRに根拠を書く。出典URLは作者の投稿の正規YouTube／ニコニコURL。権利のある音声は保存しない。収録条件に再生数がある場合は調査元・確認日もPRに書く。
- kind は voice / genre / mood / tag / feel。正の voice が必須。weight は −1〜+1、confidence は 0〜1。**未調査は属性を省略**し、0や負の重みで穴埋めしない。既存語彙を優先し、書き下ろしなど確認できる客観属性は対応する専用タグを付ける。新しいタグは質問として表示されることがあるため文意もレビューする。
- 更新は追記型。既存曲の空の年・動画・手がかりと未登録の属性だけを補完する。既存属性の重み・確度・投票数、他の曲やプレイ履歴は保持する。動画IDの二重登録、別年、不一致の既存動画、表記揺れは自動適用しない。既存の非空値を訂正したい場合は、この取込とは別に現値と変更理由を明示してレビューする。
- 一度マージしたファイルは変更・削除しない。通常の追加PRはコードやワークフローを変更しない。取込済みのファイルはD1に記録し、同じ処理を再実行しても重複させない。
- TSVから追加曲候補を作る場合は次の変換を使う。出力と根拠をレビューしてからコミットする。既存行の訂正は自動変換しない。

```sh
node backend/scripts/catalog-from-tsv.mjs 2026-12-26-example old.tsv dist/song-data.tsv dist/videos.json > catalog/changes/2026-12-26-example.json
node backend/scripts/catalog-sync.mjs check
node --test backend/tests/catalog-sync.test.mjs
```

## 本番反映

PRは認証情報なしで入力検証・SQLiteテスト・公開APIとの反映予定照合を行う。本番書き込みは main の GitHub Actions のみ。各バッチは未取込分だけを反映し、公開APIで曲・年・動画ID・属性の存在を確認した時点で取込済みと記録する。確認に失敗した場合は原因を確認してから再実行する。中断後の再実行は不足分を補い、確認済みの既存属性は上書きしない。

### 初回設定：GitHub Actions から本番D1に接続する

1. Cloudflareで本番 Worker `vocaloid-million-code-api` の **Bindings** を開き、`DB` が既存の D1 `vocaloid-million-code` に接続されていることを確認する。
2. Cloudflareの **API Tokens** で、対象アカウントだけに限定した取込専用のカスタムトークンを作る。権限は **Account → D1 → Edit** のみ。Workersのデプロイ権限やGlobal API Keyは不要。
3. このリポジトリの [Settings → Environments](https://github.com/mamoru64/vocaloid-million-code/settings/environments) で `catalog-production` を開く（なければ作成）。**Deployment branches and tags** は `main` のみに制限する。次の表に従って登録する。名前は大文字・アンダースコアも含めてそのまま使う。

| GitHubの入力欄 | 名前 | 入れる値 |
| --- | --- | --- |
| Environment secrets → Add environment secret | `CLOUDFLARE_API_TOKEN` | 手順2で発行した D1 Edit トークン。値はこの欄にだけ貼る。 |
| Environment variables → Add environment variable | `CLOUDFLARE_ACCOUNT_ID` | Cloudflareで本番Workerを開いている**アカウント**の Account ID（32桁の16進数）。ドメインの Zone ID ではない。 |
| Environment variables → Add environment variable | `CLOUDFLARE_D1_DATABASE_ID` | 本番D1 `vocaloid-million-code` の Database ID。現在の設定値は `e87828e6-4bfc-4000-92fe-62cdf8aaa67d`（[backend/wrangler.toml](../backend/wrangler.toml) の `database_id` と照合）。 |

トークンはチャット・PR・コミット・スクリーンショットに載せない。Account ID と Database ID は **Variables** に登録する。Secrets にだけ登録しても、この取込ジョブの `vars.*` には渡らない。

### 初回の40曲を取り込む

- GitHub Actionsの [Catalog validation and D1 sync](https://github.com/mamoru64/vocaloid-million-code/actions/workflows/catalog-sync.yml) → **Run workflow** → `main`。または、接続設定不足で止まった既存の実行から **Re-run failed jobs** を選ぶ。
- `sync` のログで `2026-12-26-pr-17: verified 40 song records via public API` を確認する。既存の本番データもあるため、サイトの合計曲数だけでは判定しない。以後は変更JSONのマージ時に自動実行する。新規D1の作成や既存データの全件再投入は不要。
- `Configure production D1 account, database and token before applying` は入力欄・名前・値の形式を確認する合図。この時点ではD1への書き込みはまだ行われていない。
- **Deploy to Cloudflare** はWorker本体の再デプロイ。これが成功しても、別の **Catalog validation and D1 sync** が成功するまでは楽曲が反映されたとはみなさない。

参考：[Cloudflare D1 Query API](https://developers.cloudflare.com/api/d1/methods/query/)
