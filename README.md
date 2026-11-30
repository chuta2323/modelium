# modelium.

Where ideas take shape. — ブラウザで動くUMLエディタ。

## 起動
静的HTTPサーバーでリポジトリのルートを配信してください。例：Python 3 の `python -m http.server 8000` を実行し、`http://localhost:8000` を開く。GitHub Pagesでも配信可能です。ES Modulesを使用するためHTMLの直接ダブルクリックは対象外です。

## 機能
- UML図形13種類・接続線8種類。クラス／インターフェースの属性・操作、関係ラベル、多重度を編集。
- 図形パレットからドラッグまたはクリックで配置。移動、サイズ変更、Shift複数選択、複製、削除、グリッドスナップ。
- 選択図形の接続ハンドルからドラッグ、または接続モードで始点と終点を選択。
- Undo/Redo、パン、ズーム、複数図面、JSON保存・読み込み、SVG出力。
- LocalStorageによるブラウザ内保存。重要なデータはJSONでバックアップしてください。サーバーへの送信は行いません。
- PC中心の直接操作UI。モバイルではパネル切り替えとタップ配置に対応。

## キーボード
Ctrl/Cmd+Z: Undo、Ctrl/Cmd+Shift+Z: Redo、Ctrl/Cmd+D: 複製、Ctrl/Cmd+A: 全選択、Delete: 削除、Ctrl/Cmd+S: JSON保存、Escape: 選択解除。Ctrl/Command+ホイールでズーム、通常ホイールでパン。

## 構成
- index.html: 画面構造
- style.css: モノトーン＋オレンジのUI
- core.mjs: JSON形式・検証・削除・接続点計算
- app.mjs: 描画・編集・操作・入出力
- test/core.test.mjs: Node.js標準テスト (`node --test`)

## 制限
現在は自由配置のグラフィカルエディタです。UMLの意味論的な整合性検証、シーケンス図専用の時間軸、自己接続、直交コネクタ、経路編集、整列、PNG/PDF出力は未対応。図形のラベルが大きいと枠からはみ出す場合があります。外部ライブラリ・外部フォント・外部画像は使用していません。アプリ自体のライセンスは権利者が選択するまで未指定です。
