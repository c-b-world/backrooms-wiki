-- Backrooms Wiki シードデータ（冪等: 何度実行しても重複しない）
-- 既存3階層（Level 147-SS / 365-SS / 100-SS）＋実体・オブジェクト・探索ログ。
-- 使い方: wrangler d1 execute backrooms-wiki-db --remote --file=seed.sql
INSERT INTO pages (slug, type, title, summary, body, structured, tags, categories, status, status_label, created_at, updated_at)
VALUES ('level-147-ss', 'level', '放送終了後の待合室', '午前1時47分で止まった待合室が、受付も出口もないまま無限に続く階層。椅子に座る人々は全員、正面を向いている。', '[[module Rate]]
[[f>toc]]

+ 概要
Level 147-SSは、市役所、病院、駅の待合室を混ぜたような空間である。壁の時計はすべて**午前1時47分**を指し、秒針だけが小さく震えている。蛍光灯は消えない。窓の外は真っ暗で、時々、放送終了後の砂嵐のようなノイズが横切る。

座席はどこまで歩いても途切れない。空席は少なく、座っている人々はピクトグラムのように輪郭が単純で、顔の造りを確認できない。全員が正面を向いており、こちらが通り過ぎても視線だけがついてくる感覚がある[[footnote]]人数を数えると、数え終わる頃には必ず1人増えているとされる。[[/footnote]]。

[[include component:warning |title=⚠ 警告 |body=自分の番号が呼ばれても、**絶対に立たないこと**。立つと、座っている全員が一斉にこちらを向く。]]

+ 性質
* 時計は1:47から進まないが、体感時間だけが長くなる。
* 番号表示板には、存在しないはずの番号が時々追加される。
* 館内アナウンスは穏やかな女性の声で、実在しない窓口を案内する。
* 歩くほど座席の数が増え、振り返ると来た道にも新しい椅子が置かれている。
* 自分の[[[object-bangofuda-147|番号札]]]の数字は、見ていない間に変わることがある。

+ 実体
++ [[[entity-seimen-no-hitobito|正面の人々]]]
座席に座り続ける実体。通常は動かないが、呼ばれた番号の持ち主が立つと、全員が一斉にその人物へ顔を向ける。

++ [[[entity-uketsuke-no-hito|受付の人]]]
遠くの受付カウンターの向こうにいる影。近づくとカウンターごと遠ざかるため、顔を確認した記録はない。

+ 入口と出口
[[tabview]]
[[tab 入口]]
* 閉館後の公共施設で、消えたはずの待合室の明かりを見つけて入る。
* 深夜1時47分、放送終了直後のテレビ画面を長く見つめる。
* 番号札を持ったまま、待合室の壁に背中から倒れ込む（未確認）。
[[/tab]]
[[tab 出口]]
* 自分の番号が3回呼ばれるまで、決して立たずに座り続ける。4回目のアナウンスが途中で途切れたら、空席だったはずの椅子の下に出口が現れるという。
* 「本日の受付は終了しました」というアナウンスを最後まで聞く。ただし、そのアナウンスが流れた記録はまだない。
[[/tab]]
[[/tabview]]

+ してはいけないこと
# 自分の番号が呼ばれても立たないこと。
# 座っている人々の人数を数えないこと。
# 空席に荷物を置いて席を取らないこと。その席は、あなたのための席になる。

[[collapsible show="+ 探索ログ 記録001 を開く" hide="- 探索ログを閉じる"]]
> 記録001／探索者不明
> 01:47　待合室に到着。番号札は147番。
> 01:47　アナウンス「画面前の方、147番。受付までお越しください」
> 01:47　立たなかった。全員がこちらを向いた。
> 01:47　まだ1時47分。人数を数えるのはやめた。さっきより増えている。
[[/collapsible]]

関連階層: [[[365-SS]]] / [[[100-SS]]]
~~~~', '{"designation":"Level 147-SS","danger":"Class 2","safety":"不安定","entitiesPresent":"多数","recommended":"1人（増えても意味はない）"}', '["待合室","ピクトグラム","アナウンス","1時47分","日本風"]', '["階層"]', 'published', '下書き', '2026-12-19T00:00:00.000Z', '2026-12-19T00:00:00.000Z')
ON CONFLICT(slug) DO NOTHING;
INSERT INTO revisions (page_id, editor_id, summary, snapshot, created_at)
SELECT id, NULL, 'シード投入', '{"slug":"level-147-ss","type":"level","title":"放送終了後の待合室","summary":"午前1時47分で止まった待合室が、受付も出口もないまま無限に続く階層。椅子に座る人々は全員、正面を向いている。","body":"[[module Rate]]\n[[f>toc]]\n\n+ 概要\nLevel 147-SSは、市役所、病院、駅の待合室を混ぜたような空間である。壁の時計はすべて**午前1時47分**を指し、秒針だけが小さく震えている。蛍光灯は消えない。窓の外は真っ暗で、時々、放送終了後の砂嵐のようなノイズが横切る。\n\n座席はどこまで歩いても途切れない。空席は少なく、座っている人々はピクトグラムのように輪郭が単純で、顔の造りを確認できない。全員が正面を向いており、こちらが通り過ぎても視線だけがついてくる感覚がある[[footnote]]人数を数えると、数え終わる頃には必ず1人増えているとされる。[[/footnote]]。\n\n[[include component:warning |title=⚠ 警告 |body=自分の番号が呼ばれても、**絶対に立たないこと**。立つと、座っている全員が一斉にこちらを向く。]]\n\n+ 性質\n* 時計は1:47から進まないが、体感時間だけが長くなる。\n* 番号表示板には、存在しないはずの番号が時々追加される。\n* 館内アナウンスは穏やかな女性の声で、実在しない窓口を案内する。\n* 歩くほど座席の数が増え、振り返ると来た道にも新しい椅子が置かれている。\n* 自分の[[[object-bangofuda-147|番号札]]]の数字は、見ていない間に変わることがある。\n\n+ 実体\n++ [[[entity-seimen-no-hitobito|正面の人々]]]\n座席に座り続ける実体。通常は動かないが、呼ばれた番号の持ち主が立つと、全員が一斉にその人物へ顔を向ける。\n\n++ [[[entity-uketsuke-no-hito|受付の人]]]\n遠くの受付カウンターの向こうにいる影。近づくとカウンターごと遠ざかるため、顔を確認した記録はない。\n\n+ 入口と出口\n[[tabview]]\n[[tab 入口]]\n* 閉館後の公共施設で、消えたはずの待合室の明かりを見つけて入る。\n* 深夜1時47分、放送終了直後のテレビ画面を長く見つめる。\n* 番号札を持ったまま、待合室の壁に背中から倒れ込む（未確認）。\n[[/tab]]\n[[tab 出口]]\n* 自分の番号が3回呼ばれるまで、決して立たずに座り続ける。4回目のアナウンスが途中で途切れたら、空席だったはずの椅子の下に出口が現れるという。\n* 「本日の受付は終了しました」というアナウンスを最後まで聞く。ただし、そのアナウンスが流れた記録はまだない。\n[[/tab]]\n[[/tabview]]\n\n+ してはいけないこと\n# 自分の番号が呼ばれても立たないこと。\n# 座っている人々の人数を数えないこと。\n# 空席に荷物を置いて席を取らないこと。その席は、あなたのための席になる。\n\n[[collapsible show=\"+ 探索ログ 記録001 を開く\" hide=\"- 探索ログを閉じる\"]]\n> 記録001／探索者不明\n> 01:47　待合室に到着。番号札は147番。\n> 01:47　アナウンス「画面前の方、147番。受付までお越しください」\n> 01:47　立たなかった。全員がこちらを向いた。\n> 01:47　まだ1時47分。人数を数えるのはやめた。さっきより増えている。\n[[/collapsible]]\n\n関連階層: [[[365-SS]]] / [[[100-SS]]]\n~~~~","structured":{"designation":"Level 147-SS","danger":"Class 2","safety":"不安定","entitiesPresent":"多数","recommended":"1人（増えても意味はない）"},"tags":["待合室","ピクトグラム","アナウンス","1時47分","日本風"],"categories":["階層"],"status":"published","statusLabel":"下書き"}', '2026-12-19T00:00:00.000Z' FROM pages WHERE slug = 'level-147-ss'
AND NOT EXISTS (SELECT 1 FROM revisions WHERE page_id = pages.id);
INSERT INTO pages (slug, type, title, summary, body, structured, tags, categories, status, status_label, created_at, updated_at)
VALUES ('level-365-ss', 'level', '体温の廊下', '学校の保健室へ続く廊下が終わらない階層。すべての温度計が36.5℃を示し、異常なのは自分の体温だけである。', '[[module Rate]]
[[f>toc]]

+ 概要
Level 365-SSは、夕方の学校のような廊下である。教室のドアはすべて閉まっており、中から授業の声は聞こえない。廊下の壁には体温計、気温計、水温計が等間隔に掛けられ、どれも**36.5℃**を指している。

突き当たりには「保健室」と書かれたドアが見えるが、歩いても距離が縮まらない。代わりに、脇のドアの札が少しずつ変わっていく。「相談室」「隔離室」「安静室」「画面前室」。

||~ 測定項目 ||~ 表示 ||~ 備考 ||
|| 室温 || 36.5℃ || 常に一定 ||
|| 湿度 || 36.5％ || 変化しない ||
|| 自分の体温 || 36.5℃ || 測り直すと上がる ||

+ 性質
* 室温、湿度、時計の表示がすべて36.5に関係する数値になる。
* 自分の体温を測ると、最初は必ず36.5℃である。
* 何度も測り直すと、少しずつ数値が上がっていく。
* 37.0℃を超えた瞬間、廊下の照明が一段暗くなり、隔離室のドアだけが開く[[footnote]]隔離室に入った探索者の記録は回収されていない。[[/footnote]]。

+ 実体
++ [[[entity-yogo-kyoyu|養護教諭]]]
保健室のドアの向こう側にいる気配。名前を呼ぶ声だけが聞こえ、姿を見た記録はない。

++ 検温の列
時々、廊下の先に整列した影が見える。近づくと、[[[object-taionkei|体温計]]]だけが床に並んでいる。

+ 入口と出口
[[tabview]]
[[tab 入口]]
* 学校の保健室の前で、体温を測り直し続ける。
* 発熱した状態で、知らない廊下のドアを開ける（未確認）。
[[/tab]]
[[tab 出口]]
* 体温が36.5℃に戻るまで、廊下のベンチで安静にする。
* 隔離室に入らず、「異常なし」と書かれたドアを選ぶ。ただし、そのドアは体温が上がるほど見つけにくくなる。
[[/tab]]
[[/tabview]]

[[include component:warning |title=⚠ 注意 |body=体温を何度も**測り直さないこと**。名前を呼ばれても、保健室のドアを開けないこと。]]

[[collapsible show="+ 探索ログ 記録002 を開く" hide="- 探索ログを閉じる"]]
> 記録002／下書き
> 1回目　36.5℃。異常なし。
> 2回目　36.5℃。廊下が少し長くなった。
> 3回目　36.8℃。誰かが名前を呼んだ。
> 4回目　測るのをやめた。ドアの札が「隔離室」に変わっていた。
[[/collapsible]]

関連階層: [[[147-SS]]] / [[[100-SS]]]
~~~~', '{"designation":"Level 365-SS","danger":"Class 1","safety":"比較的安全","entitiesPresent":"少数","recommended":"1〜2人"}', '["学校","保健室","体温","廊下","36.5℃"]', '["階層"]', 'published', '要調査', '2026-12-19T00:00:00.000Z', '2026-12-19T00:00:00.000Z')
ON CONFLICT(slug) DO NOTHING;
INSERT INTO revisions (page_id, editor_id, summary, snapshot, created_at)
SELECT id, NULL, 'シード投入', '{"slug":"level-365-ss","type":"level","title":"体温の廊下","summary":"学校の保健室へ続く廊下が終わらない階層。すべての温度計が36.5℃を示し、異常なのは自分の体温だけである。","body":"[[module Rate]]\n[[f>toc]]\n\n+ 概要\nLevel 365-SSは、夕方の学校のような廊下である。教室のドアはすべて閉まっており、中から授業の声は聞こえない。廊下の壁には体温計、気温計、水温計が等間隔に掛けられ、どれも**36.5℃**を指している。\n\n突き当たりには「保健室」と書かれたドアが見えるが、歩いても距離が縮まらない。代わりに、脇のドアの札が少しずつ変わっていく。「相談室」「隔離室」「安静室」「画面前室」。\n\n||~ 測定項目 ||~ 表示 ||~ 備考 ||\n|| 室温 || 36.5℃ || 常に一定 ||\n|| 湿度 || 36.5％ || 変化しない ||\n|| 自分の体温 || 36.5℃ || 測り直すと上がる ||\n\n+ 性質\n* 室温、湿度、時計の表示がすべて36.5に関係する数値になる。\n* 自分の体温を測ると、最初は必ず36.5℃である。\n* 何度も測り直すと、少しずつ数値が上がっていく。\n* 37.0℃を超えた瞬間、廊下の照明が一段暗くなり、隔離室のドアだけが開く[[footnote]]隔離室に入った探索者の記録は回収されていない。[[/footnote]]。\n\n+ 実体\n++ [[[entity-yogo-kyoyu|養護教諭]]]\n保健室のドアの向こう側にいる気配。名前を呼ぶ声だけが聞こえ、姿を見た記録はない。\n\n++ 検温の列\n時々、廊下の先に整列した影が見える。近づくと、[[[object-taionkei|体温計]]]だけが床に並んでいる。\n\n+ 入口と出口\n[[tabview]]\n[[tab 入口]]\n* 学校の保健室の前で、体温を測り直し続ける。\n* 発熱した状態で、知らない廊下のドアを開ける（未確認）。\n[[/tab]]\n[[tab 出口]]\n* 体温が36.5℃に戻るまで、廊下のベンチで安静にする。\n* 隔離室に入らず、「異常なし」と書かれたドアを選ぶ。ただし、そのドアは体温が上がるほど見つけにくくなる。\n[[/tab]]\n[[/tabview]]\n\n[[include component:warning |title=⚠ 注意 |body=体温を何度も**測り直さないこと**。名前を呼ばれても、保健室のドアを開けないこと。]]\n\n[[collapsible show=\"+ 探索ログ 記録002 を開く\" hide=\"- 探索ログを閉じる\"]]\n> 記録002／下書き\n> 1回目　36.5℃。異常なし。\n> 2回目　36.5℃。廊下が少し長くなった。\n> 3回目　36.8℃。誰かが名前を呼んだ。\n> 4回目　測るのをやめた。ドアの札が「隔離室」に変わっていた。\n[[/collapsible]]\n\n関連階層: [[[147-SS]]] / [[[100-SS]]]\n~~~~","structured":{"designation":"Level 365-SS","danger":"Class 1","safety":"比較的安全","entitiesPresent":"少数","recommended":"1〜2人"},"tags":["学校","保健室","体温","廊下","36.5℃"],"categories":["階層"],"status":"published","statusLabel":"要調査"}', '2026-12-19T00:00:00.000Z' FROM pages WHERE slug = 'level-365-ss'
AND NOT EXISTS (SELECT 1 FROM revisions WHERE page_id = pages.id);
INSERT INTO pages (slug, type, title, summary, body, structured, tags, categories, status, status_label, created_at, updated_at)
VALUES ('level-100-ss', 'level', '降水確率100％のホーム', '誰もいない駅のホームに、雨の代わりに人型の影がゆっくり降ってくる階層。天気予報は、やがてあなたの名前を読み始める。', '[[module Rate]]
[[f>toc]]

+ 概要
Level 100-SSは、深夜の駅のホームである。電車は来ない。時刻表には、すべての列車が「画面前行き」と表示されている。

雨音はするのに、地面は濡れていない。よく見ると、空から人型の影がゆっくりと降りてきて、地面に触れる直前で消えている。影同士がぶつかることはなく、傘をさすと、その上に影が立ったままになる。

[[table]]
[[row]]
[[hcell]]地域[[/hcell]]
[[hcell]]天気[[/hcell]]
[[hcell]]降水確率[[/hcell]]
[[/row]]
[[row]]
[[cell]]中央[[/cell]]
[[cell]]人雨[[/cell]]
[[cell]]100％[[/cell]]
[[/row]]
[[row]]
[[cell]]画面前[[/cell]]
[[cell]]人雨[[/cell]]
[[cell]]100％[[/cell]]
[[/row]]
[[/table]]

天気予報のアナウンスは、地域名を少しずつ探索者の生活圏に近づけていく((bibcite forecast))。

+ 性質
* 降水確率は常に100％と表示される。
* 人型の影は音を立てずに落ち、着地の瞬間だけ小さな足音がする。
* ホームのアナウンスは天気予報を読み上げ、最後には探索者の名前と体温が読み上げられるという。

+ 実体
++ [[[entity-furu-hitobito|降る人々]]]
空から降ってくる人型の影。顔はなく、両腕を体の横にまっすぐ下ろしている。

++ [[[entity-sogankyo-no-hito|双眼鏡の人]]]
向かいのホームに立ち、こちらを見ている。電車が通らないため、決して近づけない。

+ 入口と出口
[[tabview]]
[[tab 入口]]
* 雨の夜、無人の駅で「降水確率100％」の表示を見続ける。
* 天気予報で自分の住む地域だけ気温が表示されなかった日に、駅のホームへ行く（未確認）。
[[/tab]]
[[tab 出口]]
* 影が降っていない場所を見つけ、そこに立ち続ける。ただし、その場所は少しずつ狭くなる。
* 天気予報が名前を読み終える前に、[[[object-tomei-kasa|傘]]]を閉じて目を閉じる（効果は未確認）。
[[/tab]]
[[/tabview]]

[[include component:warning |title=⚠ 警告 |body=傘をささないこと。降ってくる影を**数えないこと**。向かいのホームの人物に手を振らないこと。振り返してくる。]]

[[collapsible show="+ 探索ログ 記録003 を開く" hide="- 探索ログを閉じる"]]
> 記録003／下書き
> 降水確率100％。雨は降っていない。
> 人が降っている。
> アナウンスが、知らない町の天気を読み上げている。
> だんだん、自分の家に近づいている。
[[/collapsible]]

[[bibliography title="参考文献"]]
: forecast : 架空の天気予報記録（探索者回収物）
[[/bibliography]]

関連階層: [[[147-SS]]] / [[[365-SS]]]
~~~~', '{"designation":"Level 100-SS","danger":"Class 3","safety":"危険","entitiesPresent":"多数","recommended":"行かないこと"}', '["駅","ホーム","天気予報","人雨","影"]', '["階層"]', 'published', '要調査', '2026-12-19T00:00:00.000Z', '2026-12-19T00:00:00.000Z')
ON CONFLICT(slug) DO NOTHING;
INSERT INTO revisions (page_id, editor_id, summary, snapshot, created_at)
SELECT id, NULL, 'シード投入', '{"slug":"level-100-ss","type":"level","title":"降水確率100％のホーム","summary":"誰もいない駅のホームに、雨の代わりに人型の影がゆっくり降ってくる階層。天気予報は、やがてあなたの名前を読み始める。","body":"[[module Rate]]\n[[f>toc]]\n\n+ 概要\nLevel 100-SSは、深夜の駅のホームである。電車は来ない。時刻表には、すべての列車が「画面前行き」と表示されている。\n\n雨音はするのに、地面は濡れていない。よく見ると、空から人型の影がゆっくりと降りてきて、地面に触れる直前で消えている。影同士がぶつかることはなく、傘をさすと、その上に影が立ったままになる。\n\n[[table]]\n[[row]]\n[[hcell]]地域[[/hcell]]\n[[hcell]]天気[[/hcell]]\n[[hcell]]降水確率[[/hcell]]\n[[/row]]\n[[row]]\n[[cell]]中央[[/cell]]\n[[cell]]人雨[[/cell]]\n[[cell]]100％[[/cell]]\n[[/row]]\n[[row]]\n[[cell]]画面前[[/cell]]\n[[cell]]人雨[[/cell]]\n[[cell]]100％[[/cell]]\n[[/row]]\n[[/table]]\n\n天気予報のアナウンスは、地域名を少しずつ探索者の生活圏に近づけていく((bibcite forecast))。\n\n+ 性質\n* 降水確率は常に100％と表示される。\n* 人型の影は音を立てずに落ち、着地の瞬間だけ小さな足音がする。\n* ホームのアナウンスは天気予報を読み上げ、最後には探索者の名前と体温が読み上げられるという。\n\n+ 実体\n++ [[[entity-furu-hitobito|降る人々]]]\n空から降ってくる人型の影。顔はなく、両腕を体の横にまっすぐ下ろしている。\n\n++ [[[entity-sogankyo-no-hito|双眼鏡の人]]]\n向かいのホームに立ち、こちらを見ている。電車が通らないため、決して近づけない。\n\n+ 入口と出口\n[[tabview]]\n[[tab 入口]]\n* 雨の夜、無人の駅で「降水確率100％」の表示を見続ける。\n* 天気予報で自分の住む地域だけ気温が表示されなかった日に、駅のホームへ行く（未確認）。\n[[/tab]]\n[[tab 出口]]\n* 影が降っていない場所を見つけ、そこに立ち続ける。ただし、その場所は少しずつ狭くなる。\n* 天気予報が名前を読み終える前に、[[[object-tomei-kasa|傘]]]を閉じて目を閉じる（効果は未確認）。\n[[/tab]]\n[[/tabview]]\n\n[[include component:warning |title=⚠ 警告 |body=傘をささないこと。降ってくる影を**数えないこと**。向かいのホームの人物に手を振らないこと。振り返してくる。]]\n\n[[collapsible show=\"+ 探索ログ 記録003 を開く\" hide=\"- 探索ログを閉じる\"]]\n> 記録003／下書き\n> 降水確率100％。雨は降っていない。\n> 人が降っている。\n> アナウンスが、知らない町の天気を読み上げている。\n> だんだん、自分の家に近づいている。\n[[/collapsible]]\n\n[[bibliography title=\"参考文献\"]]\n: forecast : 架空の天気予報記録（探索者回収物）\n[[/bibliography]]\n\n関連階層: [[[147-SS]]] / [[[365-SS]]]\n~~~~","structured":{"designation":"Level 100-SS","danger":"Class 3","safety":"危険","entitiesPresent":"多数","recommended":"行かないこと"},"tags":["駅","ホーム","天気予報","人雨","影"],"categories":["階層"],"status":"published","statusLabel":"要調査"}', '2026-12-19T00:00:00.000Z' FROM pages WHERE slug = 'level-100-ss'
AND NOT EXISTS (SELECT 1 FROM revisions WHERE page_id = pages.id);
INSERT INTO pages (slug, type, title, summary, body, structured, tags, categories, status, status_label, created_at, updated_at)
VALUES ('entity-seimen-no-hitobito', 'entity', '正面の人々', '待合室の椅子に座り、正面を向き続ける実体。呼ばれた番号の持ち主が立つと、全員が一斉に顔を向ける。人数を数えると増える。', '+ 概要
[[[147-SS]]]の待合室の椅子に座り、**正面を向き続ける**実体。呼ばれた番号の持ち主が立つと、全員が一斉に顔を向ける。

> 人数を数えるのはやめた。さっきより増えている。
> — 記録001

* 通常は動かない。
* 人数を数えると増える。', '{"level":"Level 147-SS","danger":"中"}', '[]', '["実体"]', 'published', '公開記事', '2026-12-19T00:00:00.000Z', '2026-12-19T00:00:00.000Z')
ON CONFLICT(slug) DO NOTHING;
INSERT INTO revisions (page_id, editor_id, summary, snapshot, created_at)
SELECT id, NULL, 'シード投入', '{"slug":"entity-seimen-no-hitobito","type":"entity","title":"正面の人々","summary":"待合室の椅子に座り、正面を向き続ける実体。呼ばれた番号の持ち主が立つと、全員が一斉に顔を向ける。人数を数えると増える。","body":"+ 概要\n[[[147-SS]]]の待合室の椅子に座り、**正面を向き続ける**実体。呼ばれた番号の持ち主が立つと、全員が一斉に顔を向ける。\n\n> 人数を数えるのはやめた。さっきより増えている。\n> — 記録001\n\n* 通常は動かない。\n* 人数を数えると増える。","structured":{"level":"Level 147-SS","danger":"中"},"tags":[],"categories":["実体"],"status":"published","statusLabel":"公開記事"}', '2026-12-19T00:00:00.000Z' FROM pages WHERE slug = 'entity-seimen-no-hitobito'
AND NOT EXISTS (SELECT 1 FROM revisions WHERE page_id = pages.id);
INSERT INTO pages (slug, type, title, summary, body, structured, tags, categories, status, status_label, created_at, updated_at)
VALUES ('entity-uketsuke-no-hito', 'entity', '受付の人', '受付カウンターの向こうにいる影。近づくほどカウンターごと遠ざかるため、姿を確認できない。', '+ 概要
[[[147-SS]]]の受付カウンターの向こうにいる影。近づくほどカウンターごと遠ざかるため、姿を確認できない。

[[include component:warning |title=注意 |body=受付へ近づこうとすると、座席の列が増える。]]', '{"level":"Level 147-SS","danger":"不明"}', '[]', '["実体"]', 'published', '公開記事', '2026-12-19T00:00:00.000Z', '2026-12-19T00:00:00.000Z')
ON CONFLICT(slug) DO NOTHING;
INSERT INTO revisions (page_id, editor_id, summary, snapshot, created_at)
SELECT id, NULL, 'シード投入', '{"slug":"entity-uketsuke-no-hito","type":"entity","title":"受付の人","summary":"受付カウンターの向こうにいる影。近づくほどカウンターごと遠ざかるため、姿を確認できない。","body":"+ 概要\n[[[147-SS]]]の受付カウンターの向こうにいる影。近づくほどカウンターごと遠ざかるため、姿を確認できない。\n\n[[include component:warning |title=注意 |body=受付へ近づこうとすると、座席の列が増える。]]","structured":{"level":"Level 147-SS","danger":"不明"},"tags":[],"categories":["実体"],"status":"published","statusLabel":"公開記事"}', '2026-12-19T00:00:00.000Z' FROM pages WHERE slug = 'entity-uketsuke-no-hito'
AND NOT EXISTS (SELECT 1 FROM revisions WHERE page_id = pages.id);
INSERT INTO pages (slug, type, title, summary, body, structured, tags, categories, status, status_label, created_at, updated_at)
VALUES ('entity-yogo-kyoyu', 'entity', '養護教諭', '保健室のドアの向こう側から名前を呼ぶ声。姿を見た記録はない。', '+ 概要
[[[365-SS]]]の保健室のドアの向こう側から名前を呼ぶ声。姿を見た記録はない。

* 体温が上がるほど、声が近くなる。
* ドアを開けてはいけない。', '{"level":"Level 365-SS","danger":"低〜中"}', '[]', '["実体"]', 'published', '公開記事', '2026-12-19T00:00:00.000Z', '2026-12-19T00:00:00.000Z')
ON CONFLICT(slug) DO NOTHING;
INSERT INTO revisions (page_id, editor_id, summary, snapshot, created_at)
SELECT id, NULL, 'シード投入', '{"slug":"entity-yogo-kyoyu","type":"entity","title":"養護教諭","summary":"保健室のドアの向こう側から名前を呼ぶ声。姿を見た記録はない。","body":"+ 概要\n[[[365-SS]]]の保健室のドアの向こう側から名前を呼ぶ声。姿を見た記録はない。\n\n* 体温が上がるほど、声が近くなる。\n* ドアを開けてはいけない。","structured":{"level":"Level 365-SS","danger":"低〜中"},"tags":[],"categories":["実体"],"status":"published","statusLabel":"公開記事"}', '2026-12-19T00:00:00.000Z' FROM pages WHERE slug = 'entity-yogo-kyoyu'
AND NOT EXISTS (SELECT 1 FROM revisions WHERE page_id = pages.id);
INSERT INTO pages (slug, type, title, summary, body, structured, tags, categories, status, status_label, created_at, updated_at)
VALUES ('entity-furu-hitobito', 'entity', '降る人々', '空からゆっくり降ってくる人型の影。傘をさすと、その上に立ったままになる。', '+ 概要
[[[100-SS]]]の空からゆっくり降ってくる人型の影。傘をさすと、その上に立ったままになる。

> 雨は降っていない。人が降っている。
> — 記録003', '{"level":"Level 100-SS","danger":"高"}', '[]', '["実体"]', 'published', '公開記事', '2026-12-19T00:00:00.000Z', '2026-12-19T00:00:00.000Z')
ON CONFLICT(slug) DO NOTHING;
INSERT INTO revisions (page_id, editor_id, summary, snapshot, created_at)
SELECT id, NULL, 'シード投入', '{"slug":"entity-furu-hitobito","type":"entity","title":"降る人々","summary":"空からゆっくり降ってくる人型の影。傘をさすと、その上に立ったままになる。","body":"+ 概要\n[[[100-SS]]]の空からゆっくり降ってくる人型の影。傘をさすと、その上に立ったままになる。\n\n> 雨は降っていない。人が降っている。\n> — 記録003","structured":{"level":"Level 100-SS","danger":"高"},"tags":[],"categories":["実体"],"status":"published","statusLabel":"公開記事"}', '2026-12-19T00:00:00.000Z' FROM pages WHERE slug = 'entity-furu-hitobito'
AND NOT EXISTS (SELECT 1 FROM revisions WHERE page_id = pages.id);
INSERT INTO pages (slug, type, title, summary, body, structured, tags, categories, status, status_label, created_at, updated_at)
VALUES ('entity-sogankyo-no-hito', 'entity', '双眼鏡の人', '向かいのホームからこちらを見ている人物。手を振ると、振り返してくる。', '+ 概要
[[[100-SS]]]の向かいのホームからこちらを見ている人物。手を振ると、振り返してくる。', '{"level":"Level 100-SS","danger":"不明"}', '[]', '["実体"]', 'published', '公開記事', '2026-12-19T00:00:00.000Z', '2026-12-19T00:00:00.000Z')
ON CONFLICT(slug) DO NOTHING;
INSERT INTO revisions (page_id, editor_id, summary, snapshot, created_at)
SELECT id, NULL, 'シード投入', '{"slug":"entity-sogankyo-no-hito","type":"entity","title":"双眼鏡の人","summary":"向かいのホームからこちらを見ている人物。手を振ると、振り返してくる。","body":"+ 概要\n[[[100-SS]]]の向かいのホームからこちらを見ている人物。手を振ると、振り返してくる。","structured":{"level":"Level 100-SS","danger":"不明"},"tags":[],"categories":["実体"],"status":"published","statusLabel":"公開記事"}', '2026-12-19T00:00:00.000Z' FROM pages WHERE slug = 'entity-sogankyo-no-hito'
AND NOT EXISTS (SELECT 1 FROM revisions WHERE page_id = pages.id);
INSERT INTO pages (slug, type, title, summary, body, structured, tags, categories, status, status_label, created_at, updated_at)
VALUES ('object-bangofuda-147', 'object', '番号札147', '待合室に入った者が持っている番号札。見ていない間に数字が変わることがある。呼ばれても立ってはいけない。', '+ 概要
[[[147-SS]]]に入った者が持っている番号札。見ていない間に数字が変わることがある。

[[include component:warning |title=⚠ 警告 |body=自分の番号が呼ばれても、**立ってはいけない**。]]', '{"level":"Level 147-SS"}', '[]', '["オブジェクト"]', 'published', '公開記事', '2026-12-19T00:00:00.000Z', '2026-12-19T00:00:00.000Z')
ON CONFLICT(slug) DO NOTHING;
INSERT INTO revisions (page_id, editor_id, summary, snapshot, created_at)
SELECT id, NULL, 'シード投入', '{"slug":"object-bangofuda-147","type":"object","title":"番号札147","summary":"待合室に入った者が持っている番号札。見ていない間に数字が変わることがある。呼ばれても立ってはいけない。","body":"+ 概要\n[[[147-SS]]]に入った者が持っている番号札。見ていない間に数字が変わることがある。\n\n[[include component:warning |title=⚠ 警告 |body=自分の番号が呼ばれても、**立ってはいけない**。]]","structured":{"level":"Level 147-SS"},"tags":[],"categories":["オブジェクト"],"status":"published","statusLabel":"公開記事"}', '2026-12-19T00:00:00.000Z' FROM pages WHERE slug = 'object-bangofuda-147'
AND NOT EXISTS (SELECT 1 FROM revisions WHERE page_id = pages.id);
INSERT INTO pages (slug, type, title, summary, body, structured, tags, categories, status, status_label, created_at, updated_at)
VALUES ('object-taionkei', 'object', '体温計', '廊下に等間隔で置かれた体温計。最初は必ず36.5℃を示すが、測り直すほど数値が上がる。', '+ 概要
[[[365-SS]]]の廊下に等間隔で置かれた体温計。最初は必ず**36.5℃**を示すが、測り直すほど数値が上がる。', '{"level":"Level 365-SS"}', '[]', '["オブジェクト"]', 'published', '公開記事', '2026-12-19T00:00:00.000Z', '2026-12-19T00:00:00.000Z')
ON CONFLICT(slug) DO NOTHING;
INSERT INTO revisions (page_id, editor_id, summary, snapshot, created_at)
SELECT id, NULL, 'シード投入', '{"slug":"object-taionkei","type":"object","title":"体温計","summary":"廊下に等間隔で置かれた体温計。最初は必ず36.5℃を示すが、測り直すほど数値が上がる。","body":"+ 概要\n[[[365-SS]]]の廊下に等間隔で置かれた体温計。最初は必ず**36.5℃**を示すが、測り直すほど数値が上がる。","structured":{"level":"Level 365-SS"},"tags":[],"categories":["オブジェクト"],"status":"published","statusLabel":"公開記事"}', '2026-12-19T00:00:00.000Z' FROM pages WHERE slug = 'object-taionkei'
AND NOT EXISTS (SELECT 1 FROM revisions WHERE page_id = pages.id);
INSERT INTO pages (slug, type, title, summary, body, structured, tags, categories, status, status_label, created_at, updated_at)
VALUES ('object-tomei-kasa', 'object', '透明な傘', 'ホームの傘立てに置かれた傘。さすと人型の影が上に立つため、使用は推奨されない。', '+ 概要
[[[100-SS]]]のホームの傘立てに置かれた傘。さすと人型の影が上に立つため、使用は推奨されない。', '{"level":"Level 100-SS"}', '[]', '["オブジェクト"]', 'published', '公開記事', '2026-12-19T00:00:00.000Z', '2026-12-19T00:00:00.000Z')
ON CONFLICT(slug) DO NOTHING;
INSERT INTO revisions (page_id, editor_id, summary, snapshot, created_at)
SELECT id, NULL, 'シード投入', '{"slug":"object-tomei-kasa","type":"object","title":"透明な傘","summary":"ホームの傘立てに置かれた傘。さすと人型の影が上に立つため、使用は推奨されない。","body":"+ 概要\n[[[100-SS]]]のホームの傘立てに置かれた傘。さすと人型の影が上に立つため、使用は推奨されない。","structured":{"level":"Level 100-SS"},"tags":[],"categories":["オブジェクト"],"status":"published","statusLabel":"公開記事"}', '2026-12-19T00:00:00.000Z' FROM pages WHERE slug = 'object-tomei-kasa'
AND NOT EXISTS (SELECT 1 FROM revisions WHERE page_id = pages.id);
INSERT INTO pages (slug, type, title, summary, body, structured, tags, categories, status, status_label, created_at, updated_at)
VALUES ('log-001', 'log', '記録001 — 立たなかった', '01:47　待合室に到着。番号札は147番。', '+ 記録001 — 立たなかった
> 01:47　待合室に到着。番号札は147番。
> 01:47　アナウンス「画面前の方、147番。受付までお越しください」
> 01:47　立たなかった。全員がこちらを向いた。
> 01:47　まだ1時47分。人数を数えるのはやめた。さっきより増えている。

関連階層: [[[147-SS]]]', '{"level":"Level 147-SS"}', '[]', '["探索ログ"]', 'published', '公開記事', '2026-12-19T00:00:00.000Z', '2026-12-19T00:00:00.000Z')
ON CONFLICT(slug) DO NOTHING;
INSERT INTO revisions (page_id, editor_id, summary, snapshot, created_at)
SELECT id, NULL, 'シード投入', '{"slug":"log-001","type":"log","title":"記録001 — 立たなかった","summary":"01:47　待合室に到着。番号札は147番。","body":"+ 記録001 — 立たなかった\n> 01:47　待合室に到着。番号札は147番。\n> 01:47　アナウンス「画面前の方、147番。受付までお越しください」\n> 01:47　立たなかった。全員がこちらを向いた。\n> 01:47　まだ1時47分。人数を数えるのはやめた。さっきより増えている。\n\n関連階層: [[[147-SS]]]","structured":{"level":"Level 147-SS"},"tags":[],"categories":["探索ログ"],"status":"published","statusLabel":"公開記事"}', '2026-12-19T00:00:00.000Z' FROM pages WHERE slug = 'log-001'
AND NOT EXISTS (SELECT 1 FROM revisions WHERE page_id = pages.id);
INSERT INTO pages (slug, type, title, summary, body, structured, tags, categories, status, status_label, created_at, updated_at)
VALUES ('log-002', 'log', '記録002 — 測り直し', '1回目　36.5℃。異常なし。', '+ 記録002 — 測り直し
> 1回目　36.5℃。異常なし。
> 2回目　36.5℃。廊下が少し長くなった。
> 3回目　36.8℃。誰かが名前を呼んだ。
> 4回目　測るのをやめた。ドアの札が「隔離室」に変わっていた。

関連階層: [[[365-SS]]]', '{"level":"Level 365-SS"}', '[]', '["探索ログ"]', 'published', '公開記事', '2026-12-19T00:00:00.000Z', '2026-12-19T00:00:00.000Z')
ON CONFLICT(slug) DO NOTHING;
INSERT INTO revisions (page_id, editor_id, summary, snapshot, created_at)
SELECT id, NULL, 'シード投入', '{"slug":"log-002","type":"log","title":"記録002 — 測り直し","summary":"1回目　36.5℃。異常なし。","body":"+ 記録002 — 測り直し\n> 1回目　36.5℃。異常なし。\n> 2回目　36.5℃。廊下が少し長くなった。\n> 3回目　36.8℃。誰かが名前を呼んだ。\n> 4回目　測るのをやめた。ドアの札が「隔離室」に変わっていた。\n\n関連階層: [[[365-SS]]]","structured":{"level":"Level 365-SS"},"tags":[],"categories":["探索ログ"],"status":"published","statusLabel":"公開記事"}', '2026-12-19T00:00:00.000Z' FROM pages WHERE slug = 'log-002'
AND NOT EXISTS (SELECT 1 FROM revisions WHERE page_id = pages.id);
INSERT INTO pages (slug, type, title, summary, body, structured, tags, categories, status, status_label, created_at, updated_at)
VALUES ('log-003', 'log', '記録003 — 降水確率100％', '降水確率100％。雨は降っていない。', '+ 記録003 — 降水確率100％
> 降水確率100％。雨は降っていない。
> 人が降っている。
> アナウンスが、知らない町の天気を読み上げている。
> だんだん、自分の家に近づいている。

関連階層: [[[100-SS]]]', '{"level":"Level 100-SS"}', '[]', '["探索ログ"]', 'published', '公開記事', '2026-12-19T00:00:00.000Z', '2026-12-19T00:00:00.000Z')
ON CONFLICT(slug) DO NOTHING;
INSERT INTO revisions (page_id, editor_id, summary, snapshot, created_at)
SELECT id, NULL, 'シード投入', '{"slug":"log-003","type":"log","title":"記録003 — 降水確率100％","summary":"降水確率100％。雨は降っていない。","body":"+ 記録003 — 降水確率100％\n> 降水確率100％。雨は降っていない。\n> 人が降っている。\n> アナウンスが、知らない町の天気を読み上げている。\n> だんだん、自分の家に近づいている。\n\n関連階層: [[[100-SS]]]","structured":{"level":"Level 100-SS"},"tags":[],"categories":["探索ログ"],"status":"published","statusLabel":"公開記事"}', '2026-12-19T00:00:00.000Z' FROM pages WHERE slug = 'log-003'
AND NOT EXISTS (SELECT 1 FROM revisions WHERE page_id = pages.id);
