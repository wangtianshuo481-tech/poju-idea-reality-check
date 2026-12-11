// Independent readers for the exported artifact, not the renderer's own input or layout helpers.
import {PDFDocument,PDFName,PDFDict,PDFArray,PDFRawStream} from 'pdf-lib';
import {inflateSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';

/** Read only logical text actually referenced by marked content in page drawing streams. */
export async function drawnLogicalText(bytes){
 const pdf=await PDFDocument.load(bytes),pages=[];
 for(const page of pdf.getPages()){
  const properties=page.node.Resources()?.lookupMaybe(PDFName.of('Properties'),PDFDict),contents=page.node.Contents();
  const streams=contents instanceof PDFArray?contents.asArray().map(r=>pdf.context.lookup(r)):[contents];
  const lines=[];
  for(const stream of streams){
   assert.ok(stream instanceof PDFRawStream,'page has an actual drawing stream');
   const filter=stream.dict.get(PDFName.of('Filter')),raw=filter?.toString()==='/FlateDecode'?inflateSync(stream.getContents()):stream.getContents();
   assert.ok(!filter||filter.toString()==='/FlateDecode','known drawing-stream decoding');
   const operators=Buffer.from(raw).toString('latin1');
   for(const m of operators.matchAll(/\/Span\s+\/(LogicalText\d+)\s+BDC([\s\S]*?)EMC/g)){
    const property=properties?.lookup(PDFName.of(m[1]),PDFDict),text=property?.lookup(PDFName.of('ActualText'))?.decodeText();
    assert.equal(typeof text,'string','drawn logical text is present');
    assert.match(m[2],/<[0-9A-Fa-f]+>\s+Tj/,'logical text accompanies visible glyph drawing');
    lines.push(text);
   }
  }
  assert.ok(lines.length,'page contains drawn text');pages.push(lines);
 }
 return{pages,text:pages.flat().join('')};
}

/** Visual bidi extraction may reorder Arabic. It must still retain every non-layout character. */
export function glyphInventory(text){
 return Array.from(text.normalize('NFC').replace(/[\s\u202a-\u202e\u2066-\u2069]/gu,'')).sort().join('');
}

/** Python's ZIP/XML reader reconstructs actual paragraph and table-cell text across font runs. */
export function docxParagraphs(bytes){
 return JSON.parse(execFileSync('python',['-c',`import io,sys,json,zipfile,xml.etree.ElementTree as E
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
 root=E.fromstring(z.read('word/document.xml'))
 ns={'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
 print(json.dumps([''.join(t.text or '' for t in p.findall('.//w:t',ns)) for p in root.findall('.//w:p',ns)],ensure_ascii=False))
`],{input:bytes,encoding:'utf8'}));
}
