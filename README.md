# oz-coden tools

[tools.oz-coden.com](https://tools.oz-coden.com/) の公開専用リポジトリです。独立したツールと共通UIを集め、機能検査を通過した静的ファイルをGitHub Pagesへ公開します。公開サイトにAPIサーバーやNode.jsの実行環境は不要です。

## ツールを探す

名前、説明、URL の識別名、分野を対象に、空白で区切った語をすべて含むツールを表示します。全角英数字と半角英数字、大文字と小文字は区別しません。検索条件は URL の # 以降に記録されます。共有する URL にも含まれます。「クリア」で全件に戻ります。

## ツール

| パス | ソース |
| --- | --- |
| `/webpage-ide/` | [simple-web-ide-for-webpage](https://github.com/oz-coden/simple-web-ide-for-webpage) |
| `/dummy-text-generator/` | [dummy-text-generator-web](https://github.com/oz-coden/dummy-text-generator-web) |
| `/json-visualizer/` | [json-visualizer-web](https://github.com/oz-coden/json-visualizer-web) |
| `/nexus-search/` | [nexus-search-web](https://github.com/oz-coden/nexus-search-web) |
| `/random-re-visualizer/` | [random-re-visualizer-web](https://github.com/oz-coden/random-re-visualizer-web) |
| `/text-analyzer/` | [text-analyzer-web](https://github.com/oz-coden/text-analyzer-web) |
| `/2d-code-generator/` | [2d-code-generator-web](https://github.com/oz-coden/2d-code-generator-web) |
| `/minecraft-datapack-to-kubejs/` | [minecraft-datapack-to-kubejs-web](https://github.com/oz-coden/minecraft-datapack-to-kubejs-web) |
| `/markdown-editor/` | [markdown-editor-web](https://github.com/oz-coden/markdown-editor-web) |

ツール本体はそれぞれのリポジトリで変更します。配色・ヘッダー・フォームなどの共通部品は [oz-coden.com-ui-web](https://github.com/oz-coden/oz-coden.com-ui-web) で変更します。

## 共通 UI の更新

`catalog.json` の `sharedUi.ref` は検証済みのコミット SHA に固定します。更新時は対象 SHA を変更し、一覧と全ツールでテーマ選択、モバイル表示、各機能を検証します。各ツールの独立配布版はそれぞれのリポジトリで管理し、集約サイトでは同じ UI を全件に適用します。

## 公開の仕組み

1. `catalog.json` の各 `ref` をコミットSHAに解決します。
2. そのSHAのソースから、公開用のHTML・CSS・JSなどを `_site/<slug>/` へコピーします。
3. 全ツールの `vendor/ui/` を、同一の共通UIコミットの配布物へそろえます。
4. 各ソースの専用テストと、全ツールのブラウザ統合検査を実行し、成功した成果物をPagesへ公開します。ソースと共通UIのLICENSEも配布物へ含めます。

`build-info.json` に公開元のコミットを、各 `shared-ui.json` にUIのコミットとハッシュを記録します。`ref` にコミットSHAを指定すれば固定版の公開もできます。

HTMLから参照するローカルのCSS・JavaScriptには、内容のハッシュをクエリとして付けます。更新前のキャッシュと新しいHTMLが混在して、画面や処理が壊れることを防ぎます。

このリポジトリの `main` へのpushと、Actionsの **Run workflow** で公開処理が動きます。各ソースの更新は毎時17分の定期実行でも検出し、変更がある場合だけ検査・公開します。GitHubの定期実行には遅延があり、無活動期間が長い公開リポジトリでは停止する場合があります。すぐ反映したい場合はRun workflowを実行してください。

公開処理全体を直列化し、新しい実行が始まった場合は古い実行を取り消します。古いソースのビルドが後から公開されることを防ぎます。

別リポジトリへの書き込みトークンや追加のSecretは使いません。ソースは公開リポジトリから取得します。

## GitHub Pages設定

Settings → Pagesで、公開元を **GitHub Actions**、カスタムドメインを `tools.oz-coden.com` に設定します。DNSは `tools.oz-coden.com` のCNAMEを `oz-coden.github.io` へ向けます。同じドメインを別のPagesリポジトリに重複設定しないでください。

## ローカルでの検査

Node.js 22以降、Git、`tar` が必要です。

```sh
npm ci
node scripts/build.mjs
npx playwright install chromium
npm run test:sources
npm test
python -m http.server 8000 --directory _site
```

最後のコマンドにはPython 3が必要です。`http://localhost:8000/` を開いて確認できます。公開済みの配布ファイルを閲覧するだけなら、これらの開発用依存関係は不要です。

すでに各リポジトリを取得してある場合は、リポジトリ名をサブディレクトリ名としてそろえ、`node scripts/build.mjs --source-root ../sources` で手元のソースを組み立てられます。専用テストにも同じ取得元を使うには、`npm run test:sources -- --source-root ../sources`を実行します。専用テストはWeb IDEのZIP・復旧、二次元コードの画像復号、レシピ変換などを検査します。ブラウザ検査はChromiumで実行します。

## LICENSE

This project is released under the [MIT License](LICENSE). 同梱した各ツールと共通UIのLICENSE・第三者ライブラリの表記も配布物に保持します。
