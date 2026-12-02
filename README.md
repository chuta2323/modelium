# modelium.

**― 構想が、形になる。**

Mermaidコードと図を連動して編集できるWebエディタ。

**[modelium. を開く](https://chuta2323.github.io/modelium/)**

Ver.2.0.1

## 主な機能

- フローチャート・クラス図・ステートマシン図・シーケンス図
- コードと基本構文の図形編集を双方向同期
- 図形の移動、接続、文字編集、ラベルの自由配置
- 自動保存、Undo / Redo、JSON・Mermaid・SVG保存、PNGコピー

## 使い方

左側にMermaidコードを入力すると、右側の編集図に反映されます。図形の追加や接続、文字の編集もコードへ反映されます。位置の情報はJSONに保存します。

高度な構文は元のコードを保持したままMermaid公式プレビューで確認できます。その場合、図形編集・画像出力は基本構文へ戻すまで利用できません。

## インストール

Chrome / EdgeのメニューやSafariの「ホーム画面に追加」からインストールできます。初回オンライン起動でキャッシュを完了すると、基本構文の作図とMermaid公式プレビューをオフラインで利用できます。更新時は開いているmodelium.のタブ・PWAをすべて閉じて再起動してください。外部画像などネット上の素材はオフラインでは表示できません。

## 旧版の図面

[Ver.1.1.1](https://chuta2323.github.io/modelium/legacy/) は引き続き利用できます。旧版のJSONと自動保存は新しい形式と分離して保持します。Next試作版の自動保存はVer.2.0.0へ引き継がれます。

## ライセンス

[MIT License](LICENSE) — Copyright (c) 2026 chuta2323

公式プレビュー: Mermaid 11.16.1を同梱しています。[MIT License](vendor/mermaid-11.16.1/LICENSE) / [依存ライブラリのライセンス表記](vendor/mermaid-11.16.1/THIRD-PARTY-NOTICES.txt)。
