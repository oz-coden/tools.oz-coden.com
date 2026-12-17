# oz-coden tools

[tools.oz-coden.com](https://tools.oz-coden.com/) で使えるブラウザツールのソース、共通 UI、テストをまとめています。ツールの追加と公開はこのリポジトリ内で完結します。

## ツール

| ツール | 用途 |
| --- | --- |
| [Web IDE](tools/webpage-ide/) | HTML・CSS・JavaScript の編集、プレビュー、ZIP 保存、下書きの復旧 |
| [ダミーテキスト](tools/dummy-text-generator/) | 文字数指定、定型文、繰り返し |
| [JSON Path Visualizer](tools/json-visualizer/) | JSON の構造と値へのアクセス方法の表示 |
| [Nexus Search](tools/nexus-search/) | 検索条件の組み立て、履歴、ブックマーク |
| [Random RE Visualizer](tools/random-re-visualizer/) | 正規表現に一致する文字列の生成 |
| [文字数カウント](tools/text-analyzer/) | 文字・行・段落などの集計 |
| [二次元コード](tools/2d-code-generator/) | コードの生成、画像保存、印刷 |
| [レシピ変換](tools/minecraft-datapack-to-kubejs/) | レシピ JSON から KubeJS 用コードへの変換 |
| [Markdown Editor](tools/markdown-editor/) | 編集、プレビュー、下書き保存とファイル入出力 |

一覧では名前、説明、分野、URL の識別名を検索できます。空白区切りの複数語をすべて含む項目を表示し、英字の大小と全角半角を区別しません。検索条件は URL のフラグメントに含まれます。共有時には内容を確認してください。

## 開発

最新ブラウザと Node.js 22 以降を使用します。リポジトリ直下で実行してください。

```sh
npm ci
npx playwright install --with-deps --only-shell chromium
npm run check
python3 -m http.server 8000 --directory _site
```

最後のコマンドはローカルで閲覧する場合の例です。Python 3 が必要です。通常の編集時は npm run build で再生成し、http://localhost:8000/ を開きます。Monaco Editor は npm ci で取得し、ビルド時にライセンスとともに配信先へコピーします。

- tools/ 以下に各ツールの公開対象を置きます。共通 UI は shared/ui/ のみで編集し、ビルド時に各配布先の vendor/ui/ にコピーします。
- 新規追加時は catalog.json に一意の slug、title、category、description を登録し、tools/{slug}/ に index.html と LICENSE を含めます。専用テストは tests/{slug}/ に置きます。
- npm run check は静的サイト生成、専用テスト、一覧とツールを横断するブラウザテストを実行します。テスト結果は test-results/ に出力します。
- npm run vendor は Markdown 用の marked と DOMPurify をロック済みパッケージから更新します。ライセンスも確認してください。
- origins.json には移行元のコミットを記録しています。旧リポジトリへの変更は自動で取り込みません。

## 公開とデータの扱い

GitHub Actions はプルリクエストと main への変更を検証します。Cloudflare Workers Builds は main から独立してビルドし、生成された _site/ だけを配信します。各ツールの URL は /{slug}/ です。公開物には共通 UI のハッシュとビルド元の情報を含めます。

### 共通テンプレートと通信の例外

ツールの index.html はビルド用テンプレートです。TOOL_HEAD、SITE_HEADER、TOOL_HEADING の各コメントを1回ずつ置きます。タイトル・カテゴリ・紹介文は catalog.json を正本とし、共通スタイル、テーマ、見出し、CSP、通信の説明はビルド時に組み立てます。画面の構成が異なる Web IDE でも設定と説明は同じ仕組みを使います。

- scripts/tool-policy.mjs で各ツールの保存内容、ライブラリ、通信の例外を指定します。例外が必要な操作の近くには DATA_WARNING コメントを置いてください。説明が未登録の場合や警告の配置が一致しない場合はビルドが失敗します。
- 入力は原則としてブラウザ内で処理します。Nexus は検索時に検索条件を選択先に渡し、Markdown は明示的に許可した場合に画像を取得します。Web IDE のコードは実行中に外部サービスへ通信できます。復旧ページはコードを実行しません。
- Web IDE のプレビューは編集画面の CSP を継承しない専用ページで実行します。sandbox に allow-same-origin を付与しないでください。実行対象は一度限りの MessageChannel で受け取り、URL には含めません。プレビュー本体は _headers の no-transform で自動書き換えから除外します。
- Cloudflare Web Analytics はゾーン側の自動挿入に対応します。静的ファイルに計測タグは含めません。許可対象は計測スクリプトと tools.oz-coden.com の /cdn-cgi/rum に限定し、機能に使う例外は上記の設定で管理します。テストでは計測先を模擬し、実際のアクセスは送信しません。

Web IDE の下書きは [復旧ページ](https://tools.oz-coden.com/webpage-ide/recovery.html) から実行せずに取り出せます。

## ライセンス

[MIT](LICENSE)。各ツールと共通 UI の LICENSE、第三者ライブラリのライセンス・通知は配布物にも同梱します。

## Cloudflare Workers Static Assets

Workers Builds で oz-coden-tools をリポジトリ直下に接続します。依存関係の自動インストールを有効にし、ビルドコマンドは空欄、デプロイコマンドは `npx wrangler deploy` に設定します。Wrangler が npm run build を実行し、生成した _site/ だけを配信します。デプロイコマンドに `--assets .` を追加すると配信元が上書きされるため、指定しないでください。

独自ドメインの割り当ては設定に含みません。公開後は tools.oz-coden.com で build-info.json、各ツールの直リンク、Web IDE の recovery.html、存在しないパスの 404 を確認します。

## 共通デザイン

[shared/ui](shared/ui) が Tools と [Link](https://github.com/oz-coden/link.oz-coden.com) の UI の正本です。site.mjs でヘッダー、ページ見出し、一覧行、フッター、404 ページを生成します。各ツールでは body 直下に `<!-- SITE_HEADER -->` を一つ置きます。各サイトの本文、検索、転送定義は利用側で管理します。

共通部分を変更したら、Link のチェックアウトで `npm run sync:ui -- ../tools.oz-coden.com` と `npm run build` を実行し、配布用コピーと shared-ui.json も更新します。サイト間の実行時通信は不要です。

## ゲームと小ネタ

Tools と Link の共通フッターから [ゲームと小ネタ](https://tools.oz-coden.com/errors/) に移動できます。全画面の Web IDE では編集領域を優先してフッターを省きます。

[errors/build.mjs](errors/build.mjs) の一覧から目次と各ゲームのページを生成します。追加時は同じ番号を [game.js](errors/game.js) の初期化処理とブラウザテストにも登録してください。個別ページは通常の静的ページとして HTTP 200 で配信します。存在しない URL では 404 を返し、復帰先と迷路へのリンクを表示します。

404、410、483 の盤面は [levels.mjs](errors/levels.mjs) がビルド時に各 128 面を生成します。ブラウザでは最初にランダムな面を選び、「同じ面をやり直す」で配置を維持し、「別の面へ」で現在と異なる面に切り替えます。テストでは生成処理とは別の探索で全盤面に解があることを確認します。
