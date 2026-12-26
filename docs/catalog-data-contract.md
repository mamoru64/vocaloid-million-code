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

初回のみ GitHub の **Settings → Environments → catalog-production** に以下を設定する。Environmentのデプロイブランチは main のみに制限する。権限は対象Cloudflareアカウントの **D1 Edit** に絞り、トークンの値はGitHubのSecret欄だけに入れる。

| 種類 | 名前 | 値 |
| --- | --- | --- |
| Secret | `CLOUDFLARE_API_TOKEN` | 対象アカウント用D1 Edit APIトークン |
| Variable | `CLOUDFLARE_ACCOUNT_ID` | 既存Workerと同じアカウントID |
| Variable | `CLOUDFLARE_D1_DATABASE_ID` | WorkerがDBとして使う既存本番D1のUUID |

設定後、Actions → **Catalog validation and D1 sync → Run workflow**（main）で初回取込を実行する。通常はマージ時に自動実行する。反映結果は実行ログの公開API照合を確認し、曲数だけでは判定しない。新規D1の作成や既存データの全件再投入は不要。

参考：[Cloudflare D1 Query API](https://developers.cloudflare.com/api/d1/methods/query/)
