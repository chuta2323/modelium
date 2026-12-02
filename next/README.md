# modelium. Next（試作版）

Mermaidコードと図形編集を連動させる新しいエディタ。[旧版](../)とは別に保存されます。

- フローチャート、クラス図、ステートマシン図、シーケンス図（安定構文を優先。Mermaid v12のベータ版ユースケース図は対象外）
- コードを入力すると図に反映。基本構文の図形・接続・文字編集はコードへ反映。
- 図形の位置はJSONに保持（Mermaid自体には保存されません）。
- 高度な構文はコードを保持したままMermaidプレビューで表示し、GUI編集を停止します。
- JSON / Mermaid / SVG保存、PNGコピー（基本構文の編集図）。
- 公式プレビューはMermaid 11.16.1をCDNから読み込むためネット接続が必要です。旧版のPWAはそのままです。

Mermaid: [MIT License](https://github.com/mermaid-js/mermaid/blob/develop/LICENSE), CDNから実行時に読み込み。modelium. は [MIT License](../LICENSE)。
