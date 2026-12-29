# oz-coden tools

[tools.oz-coden.com](https://tools.oz-coden.com/) で使えるブラウザツールのソース、共通 UI、テストをまとめています。ツール本体はこのリポジトリから公開します。

[開発環境](#開発) · [ツールの追加](#ツールを追加する) · [画面の構成](#ツール画面の構成) · [通信と保存](#共通テンプレートと通信の例外) · [Web IDE の復旧](#web-ide-の下書きと復旧) · [配信](#cloudflare-workers-static-assets)

## ツール

<!-- catalog:start -->
| ツール | 用途 |
| --- | --- |
| [Web IDE](tools/webpage-ide/) | HTML・CSS・JavaScriptを編集して、すぐにプレビュー。 |
| [ダミーテキストジェネレーター](tools/dummy-text-generator/) | 指定した文字数や回数に合わせてダミー文章を生成。 |
| [JSON Path Visualizer](tools/json-visualizer/) | JSONの構造とJavaScriptでのアクセスパスを確認。 |
| [Nexus Search](tools/nexus-search/) | 検索・詳細検索・ブックマークをひとつの画面で。 |
| [Random RE Visualizer](tools/random-re-visualizer/) | 正規表現に一致するサンプル文字列をランダム生成。 |
| [文字数カウント](tools/text-analyzer/) | 文字数・行数・段落数・読了時間をまとめて集計。 |
| [二次元コードジェネレーター](tools/2d-code-generator/) | テキストやURLを二次元コードに。PNG・SVG保存と印刷に対応。 |
| [レシピJSON → KubeJS](tools/minecraft-datapack-to-kubejs/) | データパックのレシピJSONを、KubeJSスクリプトへ一括変換。 |
| [Markdown Editor](tools/markdown-editor/) | Markdownを書きながらプレビュー。ファイル保存とブラウザ内の自動保存に対応。 |
| [KeyTandem](tools/keytandem/) | JSON・YAML・TOML・Properties・.lang をキーごとに比較。翻訳の進捗管理や設定の編集、形式変換ができます。 |
| [テキスト差分比較](tools/diff-merge/) | 左右に貼り付けるか、ファイルをドロップして比較。異なる行と文字を色分けし、編集すると差分を更新します。 |
| [いろどり](tools/irodori/) | 回答に合わせて質問が変わる性格テスト。5つの傾向と、その中の違いを振り返れます。 |
<!-- catalog:end -->

一覧では名前、説明、分野、URL の識別名を検索できます。空白区切りの複数語をすべて含む項目を表示し、英字の大小と全角半角を区別しません。検索条件は URL のフラグメントに含まれます。共有時には内容を確認してください。

## 開発

最新ブラウザと Node.js 22 以降を使用します。リポジトリ直下で実行してください。

```sh
npm ci
npx playwright install --with-deps --only-shell chromium
npm run check
python3 -m http.server 8000 --bind 127.0.0.1 --directory _site
```

最後のコマンドはローカルで閲覧する場合の例です。Python 3 が必要です。通常の編集時は npm run build で再生成し、`http://127.0.0.1:8000/` を開きます。Monaco Editor は npm ci で取得し、ビルド時に必要なモジュールとライセンスを配信先へ出力します。

- tools/ 以下に各ツールの公開対象を置きます。共通 UI は vendor/ui/ からビルド時に _site/vendor/ui/ に一度だけコピーします。各ツールと復旧ページは同じハッシュ付き URL を参照します。ローカルでも _site/ を配信ルートにしてください。
- 一覧と公開ツールの URL から `sitemap.xml` と `robots.txt` をビルド時に生成します。復旧画面とエラーページは含めません。
- サイト全体の同期で、表、共通メニュー、横断検索、作品一覧の紹介と起動リンクを更新します。共有画像はメインサイトのビルドで生成するため、その更新を先に公開します。
- npm run check は静的サイト生成、専用テスト、一覧とツールを横断するブラウザテストを実行します。テスト結果は test-results/ に出力します。
- npm run vendor は Markdown 用の marked と DOMPurify をロック済みパッケージから更新します。ライセンスも確認してください。
- origins.json には移行元のコミットを記録しています。旧リポジトリへの変更は自動で取り込みません。

### ツールを追加する

1. [一覧データ](catalog.json) の `tools` に `slug`、`title`、`category`、`description` を追加します。必要に応じて英語メニューの `titleEn` も指定します。`slug` は小文字英数字をハイフンでつないだ未使用の名前にします。`vendor` は予約済みです。
2. `tools/<slug>/` に `index.html` と必要なスタイルやスクリプトを置きます。個別の利用条件や第三者の通知がある場合は [ライセンス](#ライセンス) を確認します。[文字数カウントの例](tools/text-analyzer/index.html) と [画面の構成](#ツール画面の構成) を参照してください。ビルド後の URL は `/<slug>/` です。テスト用の入力は配信用ディレクトリの外に置きます。
3. [通信と保存の設定](scripts/tool-policy.mjs) に同じ `slug` で説明を登録します。テンプレートの必須コメントと通信が生じる操作の表示は [共通テンプレート](#共通テンプレートと通信の例外) に従います。
4. `tests/<slug>/` に `*.test.cjs`（Node のテスト）または `*.cjs`（直接実行する検査）を置きます。[横断テスト](tests/browser.cjs) は生成した一覧と各ツールを開きます。
5. `npm run sync:catalog` でこの README の表を更新し、`npm run check` を実行します。表の生成範囲は直接編集しません。`tools/` のディレクトリ名と台帳の `slug` は一致させます。
6. 管理者はサイト間の同期を行い、一覧・作品紹介・横断検索・メニュー・共有画像を確認します。ツールの実装だけを変更した場合は、台帳の再登録は不要です。

### KeyTandem の更新

エディターと一括置換用の Worker は [@keytandem/core](https://www.npmjs.com/package/@keytandem/core) をビルド時に取り込みます。型検査も同じパッケージを使います。実行中に npm へのアクセスは発生しません。

更新するときは `npm install --save-exact @keytandem/core@<version>` の `<version>` に採用する版を指定します。`npm run build -- --update-keytandem-notices` で両方のバンドルに含まれる依存ライブラリの表記を更新し、`tools/keytandem/NOTICE.txt` とロックファイルの差分を確認してから `npm run check` を実行します。

### エディターの読み込み

テキスト差分比較と Web IDE は `scripts/monaco/` の各エントリーから esbuild でまとめてビルドします。共通の編集機能と、ワーカー間で共通の処理は、それぞれ同じ URL から取得できます。差分比較では言語解析を読み込みません。

Web IDE はすべての下書きを最初に復元し、CSS と JavaScript の言語解析は対応するタブを初めて開いたときに開始します。タブを開く前でもプレビューと ZIP 保存には全ファイルが含まれます。言語を追加するときは、言語の登録、ワーカーの割り当て、タブを開いたときの動作を一緒に確認してください。

`npm run check` では補完と診断の動作を確認し、差分比較の起動時と Web IDE の各タブを開いた段階で、読み込んだ Monaco ファイルの gzip サイズの累計を表示します。同じパスは一度だけ集計します。実際の転送量はブラウザのキャッシュや配信時の圧縮方式により異なります。

### ツール画面の構成

画面ごとのスタイルは、サイト共通の `vendor/ui/ui.css`、ツール共通の `scripts/workspace.css`、各ツールの `style.css` の順に適用されます。入力欄・ボタン・パネルは共通のクラスを使い、個別の CSS にはツール固有の表示だけを置きます。

- 生成や変換は `tool-grid` の中に入力と結果を順に置きます。幅 900px 以下では同じ順で縦に並びます。
- 見出しには `tool-title` を使います。見出しの先頭に `<!-- TOOL_ICON edit -->` のように書くと、ビルド時に装飾用 SVG が入ります。利用できる名前は `scripts/tool-icons.mjs` にあります。
- Web IDE、Markdown Editor、テキスト差分比較では、表示切り替えの位置に `<!-- EDITOR_VIEWS -->` を置きます。ビルド時に `scripts/editor.css` と `scripts/editor.js` が追加され、表示モードと作業領域の拡大を共通で扱います。Web IDE の表示切り替えではコードを実行しません。差分比較の片側編集では比較時と同じモデルを使い、編集履歴を保持します。
- 操作欄は `ui-actions tool-actions`、ボタンは `ui-button` を基本に、主操作に `ui-button-primary` を加えます。編集領域には `tool-pane`、ツールバーには `tool-bar` を使えます。
- `npm run check` で、各ツールと復旧ページの共通 CSS、表示幅ごとの配置、操作ボタンの大きさと文字の切れを確認します。

## 公開とデータの扱い

GitHub Actions はプルリクエストと main への変更を検証します。Cloudflare Workers Builds は main から独立してビルドし、生成された _site/ だけを配信します。各ツールの URL は /{slug}/ です。公開物には共通 UI のハッシュとビルド元の情報を含めます。

### 共通テンプレートと通信の例外

ツールの index.html はビルド用テンプレートです。TOOL_HEAD、SITE_HEADER、TOOL_HEADING の各コメントを1回ずつ置きます。タイトル・カテゴリ・紹介文は catalog.json を正本とし、共通スタイル、テーマ、見出し、CSP、通信の説明はビルド時に組み立てます。画面の構成が異なる Web IDE でも設定と説明は同じ仕組みを使います。

- scripts/tool-policy.mjs で各ツールの保存内容、ライブラリ、通信の例外を指定します。例外が必要な操作の近くには DATA_WARNING コメントを置いてください。説明が未登録の場合や警告の配置が一致しない場合はビルドが失敗します。
- 入力は原則としてブラウザ内で処理します。Nexus は検索時に検索条件を選択先に渡し、Markdown は明示的に許可した場合に画像を取得します。Web IDE のコードは実行中に外部サービスへ通信できます。復旧ページはコードを実行しません。
- Web IDE のプレビューは編集画面の CSP を継承しない専用ページで実行します。sandbox に allow-same-origin を付与しないでください。実行対象は一度限りの MessageChannel で受け取り、URL には含めません。プレビュー本体は _headers の no-transform で自動書き換えから除外します。
- Cloudflare Web Analytics はゾーン側の自動挿入に対応します。静的ファイルに計測タグは含めません。許可対象は計測スクリプトと tools.oz-coden.com の /cdn-cgi/rum に限定し、機能に使う例外は上記の設定で管理します。テストでは計測先を模擬し、実際のアクセスは送信しません。

### 差分比較の保存を確認する

改行が LF、CRLF、混在のファイルを左右に読み込んで編集せずに保存し、元のバイト列と比較します。片側だけ編集した場合は、もう片方も確認します。

### Web IDE の下書きと復旧

各ファイルを自動保存する直前に、読み込んだ保存版が別のタブで変更されていないか照合します。Web Locks API 対応ブラウザでは、保存と初期化が同時に実行されないようにします。競合したファイルだけ自動保存を停止し、可能な場合はこのタブの編集内容を `sessionStorage` に一時退避します。

タブを閉じる前、または「保存版を読み直す」を選ぶ前に、必要な編集内容を ZIP で保存してください。[復旧ページ](https://tools.oz-coden.com/webpage-ide/recovery.html) では、コードを実行せずにタブ間で共有する保存版と、このタブの退避版を別々にダウンロードできます。復旧ページで初期化する対象は共有の保存版だけです。退避版には空のファイルも含まれます。

## ライセンス

各ツールの再利用条件は `tools/{slug}/` ごとに確認してください。ライセンスを明示したツールにはその条件が適用されます。表示のない独自部分や、一覧、共通 UI、ビルド処理を含むリポジトリ全体には再利用ライセンスを設定していません。第三者の資料やライブラリにはそれぞれの条件が適用されます。

ビルドは `LICENSE`、`LICENCE`、`COPYING`、`COPYING.LESSER`、`NOTICE` と各名前に `.txt`、`.md` を付けたファイルを原文のままコピーします。これらのファイルの用意は任意です。未設定のツールに他のツールの条件を補うことはありません。検査対象は配布前後のファイルの一致です。配布時に必要な通知やソースの提供方法は、採用するライセンスに応じて別途確認してください。

## Cloudflare Workers Static Assets

Workers Builds で oz-coden-tools をリポジトリ直下に接続します。依存関係の自動インストールを有効にし、ビルドコマンドは空欄、デプロイコマンドは `npx wrangler deploy` に設定します。Wrangler が npm run build を実行し、生成した _site/ だけを配信します。デプロイコマンドに `--assets .` を追加すると配信元が上書きされるため、指定しないでください。

独自ドメインの割り当ては設定に含みません。公開後は tools.oz-coden.com で build-info.json、各ツールの直リンク、Web IDE の recovery.html、存在しないパスの 404 を確認します。

## 共通デザイン

共通 UI の正本は oz-coden.com の `shared/ui/` です。site.mjs でヘッダー、ページ見出し、一覧行、フッター、404 ページを生成します。各ツールでは body 直下に `<!-- SITE_HEADER -->` を一つ置きます。各サイトの本文、検索、転送定義は利用側で管理します。

管理者は `npm run sync:ui -- ../oz-coden.com` で vendor/ui と shared-ui.json を更新し、`npm run check` を実行します。通常のビルドにはこのリポジトリだけで十分です。

## ゲームと小ネタ

ゲーム本体と図鑑は [Play](https://github.com/oz-coden/play.oz-coden.com) で管理します。共通フッターは [エラー図鑑](https://play.oz-coden.com/errors/) に、404 ページは迷路にリンクします。全画面の Web IDE は編集領域を優先してフッターを省きます。
