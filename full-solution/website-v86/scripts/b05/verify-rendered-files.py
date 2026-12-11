"""Read real product-generated Office/PDF files with LibreOffice and Poppler."""
from pathlib import Path
import os,subprocess,json,hashlib,xml.etree.ElementTree as ET
root=Path(__file__).resolve().parents[2]; os.chdir(root)
out=root/'docs/evidence/B05/rendered';out.mkdir(parents=True,exist_ok=True)
py=os.environ['CODEX_PRIMARY_RUNTIME_PYTHON'];runtime=Path(os.environ['CODEX_PRIMARY_RUNTIME_ROOT']);soffice=runtime/'dependencies/bin/override/soffice';env=dict(os.environ)
conf=out/'fontconfig.conf';conf.write_text(f'<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><include>/etc/fonts/fonts.conf</include><dir>{root}/public/fonts</dir></fontconfig>');env['FONTCONFIG_FILE']=str(conf)
log=open(out/'reader.log','w');results=[]
def run(args):
 p=subprocess.run([str(a)for a in args],capture_output=True,text=True,env=env,timeout=120);log.write(p.stdout+p.stderr);log.flush()
 if p.returncode:raise RuntimeError(str(args)+p.stderr)
 return p
for name in ['sample','long']:
 for kind in ['docx','pptx','pdf']:
  dest=out/(name+'-'+kind);dest.mkdir(exist_ok=True)
  for old in dest.glob('*.png'):old.unlink()
  source=root/f'docs/evidence/B05/files/{name}.{kind}'
  if kind=='docx':
   run([py,'/root/.codex/skills/builtins/documents/render_docx.py',source,'--output_dir',dest,'--emit_pdf']);pdf=dest/(name+'.pdf')
  elif kind=='pptx':
   run([soffice,'--headless','--convert-to','pdf','--outdir',dest,source]);pdf=dest/(name+'.pdf');run(['pdftoppm','-scale-to','1600','-png',pdf,dest/'slide'])
  else:
   pdf=source;reader=run(['pdftoppm','-scale-to','1500','-png',pdf,dest/'page']);assert not reader.stderr.strip(),reader.stderr
  extract=run(['pdftotext','-layout',pdf,'-']).stdout;assert ('END-LONG'if name=='long'else'END-短稿')in ''.join(extract.split()),(name,kind,'Tail lost');assert '仍在考虑'in extract or name=='long'
  bbox=dest/'text-bounds.html';run(['pdftotext','-bbox',pdf,bbox]);tree=ET.parse(bbox);ns={'h':'http://www.w3.org/1999/xhtml'}
  pages=tree.findall('.//h:page',ns);words=0
  for page in pages:
   width=float(page.attrib['width']);height=float(page.attrib['height'])
   for word in page.findall('.//h:word',ns):
    words+=1
    for low,high,lim in [('xMin','xMax',width),('yMin','yMax',height)]:
     assert float(word.attrib[low])>=-0.5 and float(word.attrib[high])<=lim+0.5,(name,kind,word.text,word.attrib)
  assert words>10
  result={'fixture':name,'format':kind,'pages':len(pages),'words':words,'bytes':source.stat().st_size,'sha256':hashlib.sha256(source.read_bytes()).hexdigest(),'tailPresent':True,'boundsWithinPage':True,'reader':'LibreOffice Writer/Impress + Poppler'if kind!='pdf'else'Poppler with embedded TrueType font; zero reader warnings'};results.append(result)
report={'passed':True,'scope':'Actual binary opened by compatible Office software/PDF reader; all rendered pages require separate visual inspection','files':results,'realProviderCalls':0,'productionWrites':0};(out.parent/'file-reader-validation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2));print(json.dumps(report,ensure_ascii=False))
conf.unlink();log.close()
