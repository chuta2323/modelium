# modelium.

**― 構想が、形になる。**

Mermaidコードと図を連動して編集できるWebエディタ。

**[modelium. を開く](https://chuta2323.github.io/modelium/)**

Ver.2.0.0

## 主な機能

- フローチャート・クラス図・ステートマシン図・シーケンス図
- コードと基本構文の図形編集を双方向同期
- 図形の移動、接続、文字編集、ラベルの自由配置
- 自動保存、Undo / Redo、JSON・Mermaid・SVG保存、PNGコピー

## 使い方

左側にMermaidコードを入力すると、右側の編集図に反映されます。図形の追加や接続、文字の編集もコードへ反映されます。位置の情報はJSONに保存します。

高度な構文は元のコードを保持したままMermaid公式プレビューで確認できます。その場合、図形編集・画像出力は基本構文へ戻すまで利用できません。

## インストール

Chrome / EdgeのメニューやSafariの「ホーム画面に追加」からインストールできます。初回キャッシュ完了後、基本構文の作図はオフラインで利用できます。公式プレビューはCDNからMermaidを読み込むため、ネット接続が必要です。

## 旧版の図面

[Ver.1.1.1](https://chuta2323.github.io/modelium/legacy/) は引き続き利用できます。旧版のJSONと自動保存は新しい形式と分離して保持します。Next試作版の自動保存はVer.2.0.0へ引き継がれます。

## ライセンス

[MIT License](LICENSE) — Copyright (c) 2026 chuta2323

公式プレビュー: Mermaid 11.16.1 ([MIT License](https://github.com/mermaid-js/mermaid/blob/develop/LICENSE)) を実行時にCDNから読み込みます。
