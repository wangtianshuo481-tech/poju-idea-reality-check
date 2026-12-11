"""Reproducible static font shards; no manuscript text is read. SIL OFL sources named in SOURCE.md."""
import json,hashlib,shutil,io
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.cu2quPen import Cu2QuPen
root=Path(__file__).resolve().parents[2];out=root/'public/fonts/export';out.mkdir(exist_ok=True)
manifest={'fonts':{},'cjkPages':{}}
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def record(key,p):
 f=TTFont(p);manifest['fonts'][key]={'file':'/fonts/export/'+p.name,'sha256':digest(p),'bytes':p.stat().st_size,'coverage':sorted(f.getBestCmap())};f.close()
for key,name in [('base','NotoSans'),('ar','NotoSansArabic'),('dev','NotoSansDevanagari'),('th','NotoSansThai'),('my','NotoSansMyanmar')]:
 p=out/(name+'-Regular.ttf');shutil.copyfile('/usr/share/fonts/truetype/noto/'+p.name,p);record(key,p)
# Static TTF SC previously visually validated. Shard by Unicode block; embed each used shard whole.
source=root/'public/fonts/NotoSansSC-Regular.ttf';raw=source.read_bytes();cmap=TTFont(io.BytesIO(raw)).getBestCmap();pages={cp//256 for cp in cmap if cp>=0x2000}
for page in sorted(pages):
 f=TTFont(io.BytesIO(raw));opt=subset.Options();opt.notdef_outline=True;opt.layout_features=['*'];sub=subset.Subsetter(options=opt);sub.populate(unicodes=[cp for cp in cmap if cp//256==page]);sub.subset(f)
 name='PojuExportSC'+format(page,'04x');f['name'].setName(name,1,3,1,0x409);f['name'].setName(name,4,3,1,0x409);f['name'].setName(name,6,3,1,0x409);p=out/(name+'.ttf');f.save(p);record('sc'+str(page),p);manifest['cjkPages'][str(page)]='sc'+str(page)
# Convert the licensed system Korean CFF face to static quadratic TrueType, after Hangul-only subsetting.
f=TTFont('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',fontNumber=1)
opt=subset.Options();opt.notdef_outline=True;opt.layout_features=['*'];sub=subset.Subsetter(options=opt);sub.populate(unicodes=list(range(0x1100,0x1200))+list(range(0x3130,0x3190))+list(range(0xA960,0xA980))+list(range(0xAC00,0xD7B0))+list(range(0xD7B0,0xD800)));sub.subset(f)
order=f.getGlyphOrder();gs=f.getGlyphSet();glyphs={}
for name in order:
 pen=TTGlyphPen(gs);cu=Cu2QuPen(pen,max_err=1,reverse_direction=True);gs[name].draw(cu);glyphs[name]=pen.glyph()
fb=FontBuilder(f['head'].unitsPerEm,isTTF=True);fb.setupGlyphOrder(order);fb.setupCharacterMap(f.getBestCmap());fb.setupGlyf(glyphs);fb.setupHorizontalMetrics(f['hmtx'].metrics);fb.setupHorizontalHeader(ascent=f['hhea'].ascent,descent=f['hhea'].descent)
fb.setupNameTable({'familyName':'Poju Export Hangul','styleName':'Regular','uniqueFontIdentifier':'PojuExportHangulRegular','fullName':'Poju Export Hangul Regular','psName':'PojuExportHangulRegular','version':'Version 1.0','copyright':'Copyright 2014-2021 Adobe. Reserved Font Name Source. Licensed under SIL Open Font License 1.1.'});fb.setupOS2(sTypoAscender=f['OS/2'].sTypoAscender,sTypoDescender=f['OS/2'].sTypoDescender,usWinAscent=f['OS/2'].usWinAscent,usWinDescent=f['OS/2'].usWinDescent);fb.setupPost()
for table in ['GSUB','GPOS','GDEF','BASE']:
 if table in f:fb.font[table]=f[table]
p=out/'PojuExportHangul-Regular.ttf';fb.save(p);record('ko',p)
(root/'lib/export-font-manifest.json').write_text(json.dumps(manifest,separators=(',',':')))
shutil.copyfile('/usr/share/doc/fonts-noto-core/copyright',out/'LICENSE-Noto-Core.txt')
print(json.dumps({'fonts':len(manifest['fonts']),'bytes':sum(f['bytes'] for f in manifest['fonts'].values())}))
