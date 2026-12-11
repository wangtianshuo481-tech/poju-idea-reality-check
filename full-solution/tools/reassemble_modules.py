import json,pathlib,sys
p=pathlib.Path(sys.argv[1]); idx=json.loads((p/"modules.json").read_text()); out={}
for n in idx["parts"]: out.update(json.loads((p/n).read_text()))
(p/"modules.full.json").write_text(json.dumps(out,ensure_ascii=False,indent=1))
print(len(out),"modules ->",p/"modules.full.json")
