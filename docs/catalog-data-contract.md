# 楽曲データの契約 v2

本番の正本は Cloudflare D1。GitHubの `catalog/changes/YYYY-MM-DD-名前.json` はレビュー可能な**追加・補完差分**、`catalog/corrections/YYYY-MM-DD-名前.json` はレビュー可能な**訂正差分**。公開サイトの楽曲一覧は D1 のみを参照する。動画IDもD1を優先し、未登録時のみ旧 `dist/videos.json` の参照情報を利用する（#75）。公開TSVは廃止済み。追加・補完・訂正はいずれも catalog 差分で出し、通常は `dist/` を同期しない。トークン、音源、歌詞、未公開情報はコミットしない。

## 追加・補完差分（catalog/changes/）

### 入力例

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
- 曲当てヒントの類似概念集約（`tag:初期`＋`era:*` を `era` 概念、`nico:*` を別枠の `nico` 概念で最大1つ、ロック系を `rock` 概念に集約し、`feel:重さ` は別概念とする境界。#65で確定、詳細は [レビューチェックリスト](catalog-review-checklist.md) の「質問の重複回避」）は表示側の重複回避であり、属性登録を省略する理由にしない。該当する属性は通常どおり登録する。歌唱系ヒントの重複整理（#66）についても同様に、公式クレジットに基づく各音源を登録する。
- 更新は追記型。既存曲の空の年・動画・手がかりと未登録の属性だけを補完する。既存属性の重み・確度・投票数、他の曲やプレイ履歴は保持する。動画IDの二重登録、別年、不一致の既存動画、表記揺れは自動適用しない。既存の非空値を訂正したい場合は、次節の訂正差分を使う。
- 一度マージしたファイルは変更・削除しない。通常の追加PRはコードやワークフローを変更しない。取込済みのファイルはD1に記録し、同じ処理を再実行しても重複させない。
- TSVから追加曲候補を作る場合は次の変換を使う。出力と根拠をレビューしてからコミットする。既存行の訂正は自動変換しない。検証済みの動画IDを収めた入力用JSONを用意する（既存の動画参照は必要に応じて読み取ってよい）。コミットするのは変換結果の catalog 差分のみ。

```sh
node backend/scripts/catalog-from-tsv.mjs 2026-12-26-example old.tsv new.tsv review-video-map.json > catalog/changes/2026-12-26-example.json
node backend/scripts/catalog-sync.mjs check
node --test backend/tests/catalog-sync.test.mjs
```

### 書込み前に拒否された未適用バッチの置換（version 2）

既にマージした追加・補完差分が、既存曲・動画の衝突などで**書込み前に拒否され、未適用**であるとログで確認できた場合のみ、元ファイルを変更せず新しい `catalog/changes/` ファイルを追加して置換する。置換差分は `{"version":2,"id":"新しいID","supersedes":{"id":"元のID","digest":"元ファイルのSHA-256"},"songs":[...元の変更していない一部の曲...]}`。除外の理由と根拠はPRに明記する。元の曲レコードの変更や追加、全件の置換、複数の置換・連鎖は許可しない。適用済みの元バッチを置換しようとした場合は本番書込み前に停止する。訂正・新規補完は従来の差分で行う。置換差分は新しいIDとdigestで反映・記録され、元バッチは再実行しない。

個別の `preview <ID>` で衝突が検出された場合はコマンドを失敗させる。PRの検証CIが成功するまでマージしない（本番側の衝突チェックも保持）。

## 訂正差分（catalog/corrections/）

既存の非空値の訂正（作者名義・曲名・年・手がかり・動画の差し替え）と、誤って付いた属性の削除は、訂正差分で正式に扱う。追加・補完差分に訂正後のキーを書いてはいけない（動画IDの衝突として取込が失敗する）。

### 入力例

```json
{
  "version": 1,
  "id": "2026-12-26-fix-example",
  "corrections": [{
    "target": {"producer": "誤った作者名義", "title": "誤った曲名"},
    "expect": {
      "year": 2025,
      "video": {
        "provider": "youtube",
        "id": "KlTNKOnfXFk",
        "source": "https://www.youtube.com/watch?v=KlTNKOnfXFk"
      }
    },
    "set": {"producer": "正しい作者名義", "title": "正しい曲名"},
    "removeAttributes": [{"kind": "voice", "name": "誤った歌唱"}],
    "addAttributes": [{"kind": "voice", "name": "正しい歌唱", "weight": 1, "confidence": 1}],
    "reason": "公式クレジットと異なるため",
    "sources": ["https://example.com/official"]
  }]
}
```

- ファイル名と id を一致させる。1件以上100件以下。`target` は訂正前の現行キー（作者＋曲名）。対象は**すでに本番D1に取り込まれている曲**に限る。同じマージで追加と訂正を同時に行わない（訂正の適用は追加より先に走るため、対象が見つからず失敗する）。
- `expect`（任意）には、想定する現行の年・手がかり・動画を書く。現行値が `expect` とも `set` とも一致しない場合は競合として適用を止め、人手で確認する。キー変更時は `expect` に年と動画を書くことを推奨する。
- `set`（任意）には変更する項目だけを書く。作者・曲名・年・手がかり・動画。書かれていない項目は保持する。
- `removeAttributes`（任意）は明示した属性だけを削除する。書かれていない属性の重み・確度・投票数は保持する。`addAttributes`（任意）は未登録の属性だけを追加し、既存の重み・確度・投票数は上書きしない。重み・確度を変更したい場合は、同じ属性を `removeAttributes` と `addAttributes` の両方に書く（削除して入れ直すため投票数はリセットされる）。
- `reason` と `sources`（根拠URL、httpsのみ、1件以上）は必須。現値・訂正値・根拠がレビューで追えるようにする。
- 訂正後のキーが別の既存曲や、同じファイル内の別の対象・訂正後キーと衝突する場合は競合として適用を止める。動画を差し替える場合、差し替え先の動画IDが別の曲に登録済みなら競合になる。
- 一度マージした訂正ファイルは変更・削除しない。適用済みのファイルはD1の `catalog_corrections` に記録し、再実行しても二重適用しない。適用が途中で止まっても、再実行で不足分だけが反映される（冪等）。適用済みファイルの内容が変わっている場合は失敗する。
- 訂正PRは、通常の追加PRとは分ける。曲名・作者名・動画参照を変える場合も訂正差分のみで出し、公開TSVや `dist/videos.json` は同期・変更しない。属性の深掘り・補完だけの変更は訂正差分ではなく追加・補完差分を使う。

### 誤登録を見つけたら（運用手順）

誤登録は、推理の誤判定を生んだまま本番に残る方が、訂正作業そのものよりリスクが大きい。見つけたら「深掘り・補完の対象から除外する」で止めず、根拠を確認したうえで訂正差分を即出す。除外は、訂正PRのマージと本番反映が済むまでの暫定措置に限る。

1セットの手順は次のとおり。

1. 公式クレジット・作者投稿など一次資料で根拠を確認し、根拠URLを控える（`sources` に必須）。
2. 対象曲を列挙する。同じプロデューサーの同 voice 曲など、同じ誤りが広がっていないかを一括で確認する。レン／闇音レンリのような似た名前の取り違えや、既存曲の voice を無条件に引き継いだ登録に注意する。
3. 訂正担当を先に共有して重複を避ける（分業の目安は、ねぎね＝曲追加・訂正、ねぎ＝属性深掘り。ただし発見者がそのまま即訂正できる場合は、担当の順番を待たず、共有したうえで進めてよい）。
4. 訂正差分を書く。`target` に現行キー、`expect` に想定する現行の年・動画、属性の削除・追加は明示し、`reason` と `sources` を付ける。
5. 訂正は `catalog/corrections/` の訂正差分のみで出す。曲名・作者名・動画参照を変える場合も公開TSVや `dist/videos.json` は同期せず、`dist/` は変更しない。
6. `node backend/scripts/catalog-sync.mjs check` と preview で、対象が訂正判定（correct）になることを確認してからPRを出す。
7. マージ後は、まず main の sync（GitHub Actions の catalog-sync）の適用・照合結果を確認する。sync は公開APIで訂正後キーと削除済み属性の不在を照合し、確認できた時点で適用済みとして記録するため、通常はこの成功が本番反映の確認になる。現行の公開APIは `GET /api/songs` の全曲取得しかなく、対象曲だけを公開APIで照合する手段はないので、確認のためだけに全曲取得を繰り返さない。
8. sync の結果だけでは足りず追加の個別照合が必要な場合に限り、権限がある担当が対象キー（作者＋曲名）で絞る読み取り専用の確認を行い、訂正後キーと削除済み属性の不在を確認できたら、除外を解除し、関係者に連絡する。既存のCI・sync 自体が行う全件取得の削減は、ここでの運用手順とは別の改善として扱う。

除外リストを使う場合は、各曲に担当と訂正PRの状態（未作成／レビュー中／マージ済み・本番反映待ち）を紐づけて管理し、放置しない。除外が長引いた場合は、担当と訂正PRの状態を定期的に共有し直し、誰が次に何をするかをはっきりさせる。

## 本番反映

PRは認証情報なしで入力検証・SQLiteテスト・公開APIとの反映予定照合を行う。本番書き込みは main の GitHub Actions のみ。適用順は**訂正差分 → 追加・補完差分**で、各ファイルは未適用分だけを反映し、公開APIで曲・年・動画ID・属性の存在（訂正の場合は訂正後キーと削除済み属性の不在も）を確認した時点で適用済みと記録する。確認に失敗した場合は原因を確認してから再実行する。中断後の再実行は不足分を補い、確認済みの既存属性は上書きしない。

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
