import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const root=process.cwd(),out=resolve(root,'outputs/ux03-response-text');mkdirSync(out,{recursive:true});
const source=readFileSync(resolve(root,'components/response-text.tsx'),'utf8');
writeFileSync(resolve(out,'response-text.mjs'),ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
const {ResponseText}=await import(pathToFileURL(resolve(out,'response-text.mjs')).href+'?'+Date.now());
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;};
const render=text=>renderToStaticMarkup(React.createElement(ResponseText,{text}));

let html=render('第一段\n仍在同一段\n\n第二段');
ok(html.includes('class="response-text"'),'named formatting container');
ok(html.includes('<p>第一段<br/>仍在同一段</p>'),'single newline stays visible');
ok(html.includes('<p>第二段</p>'),'blank line separates paragraphs');
html=render('# 先确认条件\n## 再看差异\n### 目前未知\n###### 更小的说明');
ok(html.includes('<h3>先确认条件</h3>'),'top answer heading fits below page heading');
ok(html.includes('<h4>再看差异</h4>'),'second heading supported');
ok(html.includes('<h5>目前未知</h5>'),'third heading supported');
ok(html.includes('<h6>更小的说明</h6>'),'deep answer heading bounded');
html=render('- 保留工作\n* 先试一周\n+ 可以暂停\n\n3. 先看材料\n5) 再讨论');
ok(html.includes('<ul><li>保留工作</li><li>先试一周</li><li>可以暂停</li></ul>'),'basic unordered markers share a list');
ok(html.includes('<ol start="3">'),'ordered list keeps non-one start');
ok(html.includes('<li value="5">再讨论</li>'),'explicit ordered marker is preserved');
html=render('这是**保留条件**，输入 `npm test`。\n\n**里面也能有 `代码`**');
ok(html.includes('<strong>保留条件</strong>'),'bold text is formatted');
ok(html.includes('<code>npm test</code>'),'inline code supported');
ok(html.includes('<strong>里面也能有 <code>代码</code></strong>'),'inline code inside bold supported');
html=render('```ts\nconst n = 1;\nif (n < 2) console.log("ok");\n```');
ok(html.includes('class="response-code-language">ts</span>'),'safe language label visible');
ok(html.includes('<pre><code>const n = 1;\nif (n &lt; 2) console.log(&quot;ok&quot;);</code></pre>'),'code retains exact newlines and escapes');
html=render('```\n<script>alert(1)</script>');
ok(html.includes('<pre><code>&lt;script&gt;alert(1)&lt;/script&gt;</code></pre>'),'unclosed fence is inert code');
html=render('````js\nconst newline = "\\n";\n```\nconst path = "C:\\new\\notes";\n````');
ok(html.includes('<pre><code>const newline = &quot;\\n&quot;'), 'typed code preserves a literal escape');
ok(html.includes('\n```\nconst path = '), 'a shorter nested fence remains inside code');
ok((html.match(/<pre>/g)||[]).length===1, 'variable fence is a single inert code block');
const attacks=[
  '<script>alert(document.cookie)</script>',
  '<img src=x onerror=alert(1)>',
  '<iframe src="https://example.test/"></iframe>',
  '[打开](javascript:alert(1))',
  '[data](data:text/html,<script>alert(1)</script>)',
  '![图片](https://example.test/track.png)',
  '<a href="javascript:alert(1)">点这里</a>',
  '**<svg onload=alert(1)>**',
  '`<img src=x onerror=alert(1)>`'
];
for(const attack of attacks){
 html=render(attack);
 ok(!/<(?:script|img|iframe|svg|a)(?:\s|>)/i.test(html),'no active markup or links from '+attack);
 const plain=attack.replace(/^\*\*|\*\*$/g,'').replace(/^`|`$/g,'');
 const escaped=plain.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#x27;');
 ok(html.includes(escaped),'unsupported markup and unsafe URL remain visible inert text');
}
const original='# 原话\r\n**我不决定**\r\n\r\n```txt\r\n<原件>\r\n```';
const before=original;html=render(original);ok(original===before,'rendering does not mutate original answer');
ok(html.includes('我不决定'),'negation content preserved');
ok(html.includes('&lt;原件&gt;'),'source-looking HTML stays text');
ok(render('').includes('class="response-text"'),'empty answer renders safely');
ok(render('未结束 **粗体 和 `代码').includes('未结束 **粗体 和 `代码'),'unclosed inline markers remain original text');
ok(!source.includes('dangerouslySetInnerHTML'),'no raw HTML injection API');
ok(!source.includes('fetch('),'presentation makes no network call');

html=render('[官方说明](https://example.test/docs?q=一&from=answer) 和 [HTTP页面](http://example.test/path)');
ok(html.includes('<a href="https://example.test/docs?q=一&amp;from=answer"'),'explicit https Markdown URL becomes a link');
ok(html.includes('>官方说明</a>'),'explicit link keeps its label');
ok(html.includes('<a href="http://example.test/path"'),'explicit http URL is supported');
ok((html.match(/target="_blank"/g)||[]).length===2,'web links open separately');
ok((html.match(/rel="noopener noreferrer"/g)||[]).length===2,'every created link blocks opener and referrer leakage');
ok((html.match(/referrerPolicy="no-referrer"/g)||[]).length===2,'every created link explicitly suppresses its referrer');
html=render('查看 https://example.test/a?q=1&b=2。 再看 (http://example.test/wiki/A_(B)).');
ok(html.includes('href="https://example.test/a?q=1&amp;b=2"'),'bare URL escapes query separators safely');
ok(html.includes('</a>。'),'Chinese sentence punctuation stays outside a bare link');
ok(html.includes('href="http://example.test/wiki/A_(B)"'),'balanced URL parentheses are retained');
ok(html.includes('</a>).'),'unmatched closing punctuation stays outside a bare link');
html=render('[维基](https://example.test/wiki/A_(B)) **[可读说明](https://example.test/strong)**');
ok(html.includes('href="https://example.test/wiki/A_(B)"'),'Markdown URL accepts balanced parentheses');
ok(html.includes('<strong><a href="https://example.test/strong"'),'links work inside supported bold text');
html=render('[**粗体标签**](https://example.test/)');
ok(html.includes('<strong>粗体标签</strong></a>'),'safe inline formatting is allowed in a link label');
for(const unsafe of ['[js](javascript:alert(1))','[data](data:text/html,https://example.test/)','[协议相对](//example.test/)','[相对](/account)','[FTP](ftp://example.test/)','[坏链接](https://)','[控制](https://example.test/\u0001x)','[反斜线](https://example.test/\\@other.test)','[未结束](https://example.test/']){
 html=render(unsafe);
 ok(!html.includes('<a '),'unsupported or malformed destination remains inert: '+unsafe);
}
ok(!render('[](https://example.test/) [  ](https://example.test/)').includes('<a '),'empty link labels remain readable syntax instead of invisible links');
html=render('![说明](https://example.test/remote.png) ![未结束](https://example.test/remote.png');
ok(!/<(?:a|img)\s/.test(html),'complete and incomplete image syntax create no images or links');
html=render('`https://example.test/code`\n\n```html\n<a href="https://example.test/">链接</a>\nhttps://example.test/raw | **原文**\n```');
ok(!html.includes('<a '),'inline and fenced code never linkify URLs');
ok(html.includes('https://example.test/raw | **原文**'),'code block retains table and emphasis markers');
html=render('<img src="https://example.test/image" onerror="alert(1)"> <style>body{display:none}</style>');
ok(!/<(?:a|img|style)\s|<style>/.test(html),'raw HTML with URLs stays inert text');
html=render('https://example.test/" onclick="alert(1)');
ok(!/<a\b[^>]*\sonclick=/.test(html),'URL-adjacent quote cannot add an anchor event handler');
ok(html.includes('&quot; onclick=&quot;alert(1)'),'URL-adjacent text remains visible and escaped');
html=render('data:text/plain,https://example.test/x javascript:https://example.test/y prefixhttps://example.test/z');
ok(!html.includes('<a '),'web-looking substrings within other schemes or words are not auto-linked');

html=render('| 项目 | 条件 |\n| :--- | ---: |\n| 甲 | **确认** |\n| 乙 | [说明](https://example.test/) |');
ok(html.includes('class="response-table-scroll"'),'table has a dedicated local scroll container');
ok(html.includes('role="region" aria-label="回答表格" tabindex="0"'),'table region is named and keyboard focusable');
ok(html.includes('<table><thead><tr><th scope="col" style="text-align:left">项目</th>'),'table has semantic column headers');
ok(html.includes('<th scope="col" style="text-align:right">条件</th>'),'whitelisted column alignment is preserved');
ok(html.includes('</thead><tbody><tr><td'),'table has separate header and body groups');
ok(html.includes('<strong>确认</strong>'),'supported inline formatting works in a cell');
ok(html.includes('href="https://example.test/"'),'safe links work in table cells');
html=render('名称 | 结果\n--- | :---:\n甲 | 可以暂停');
ok(html.includes('<table>'),'table works without optional outer pipes');
ok(html.includes('style="text-align:center">结果</th>'),'center alignment uses a fixed safe value');
html=render('| 字段 \\| 别名 | 结果 |\n| --- | --- |\n| `a|b` | 原样 \\| |');
ok(html.includes('字段 | 别名</th>'),'escaped pipe does not split a header cell');
ok(html.includes('<code>a|b</code>'),'inline code pipe does not split a cell');
ok(html.includes('原样 |</td>'),'escaped final pipe remains in its cell');
ok(render('字段 | 结果\n--- | ---\n甲 | 末尾 \\|').includes('末尾 |</td>'),'escaped trailing pipe without outer border is not dropped');
html=render('字段 | 结果\n--- | ---\n甲 | 一\n不完整 | 仍保留 | 第三列\n\n下一段');
ok(html.includes('</table></div><p>不完整 | 仍保留 | 第三列</p>'),'mismatched row remains visible outside the table');
ok(html.includes('<p>下一段</p>'),'paragraph after a table remains intact');
html=render('普通说明\n字段 | 结果\n--- | ---\n甲 | 一');
ok(html.includes('<p>普通说明</p><div class="response-table-scroll"'),'table begins after an adjacent paragraph without losing either');
for(const plainTable of ['a | b\n-- | ---\nc | d','a | b\n--- | --- | ---\nc | d','`a|b`\n--- | ---','```txt\na | b\n--- | ---\nc | d\n```']){
 html=render(plainTable);
 ok(!html.includes('<table>'),'malformed or fenced table syntax remains text/code');
}
html=render('| <script>alert(1)</script> | 链接 |\n| --- | --- |\n| ![图](https://example.test/x.png) | [危险](javascript:alert(1)) |');
ok(!/<(?:script|img|a)\b/.test(html),'table cells cannot introduce raw HTML, images or executable links');
ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'),'unsafe-looking table content is still readable');
console.log(JSON.stringify({passed:true,checks,scope:'actual synthetic React SSR and unsafe-text counterexamples; not browser/provider semantics'}));
