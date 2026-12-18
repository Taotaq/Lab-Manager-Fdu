"""Offline evaluation. CSV columns: file,name,cas,cap,unit. Paths are relative to the CSV."""
from pathlib import Path
import csv, sys, time
from recognition import recognize, decode, MODEL

def measure(path):
    with path.open(encoding='utf-8-sig',newline='') as file:
        items=list(csv.DictReader(file))
    for engine in (['ocr','vision'] if MODEL and '--vision' in sys.argv else ['ocr']):
        counters={k:[0,0,0] for k in ['name','cas','size']}
        for row in items:
            im,_=decode((path.parent/row['file']).read_bytes())
            start=time.monotonic()
            r=recognize(im,engine)
            f=r['fields']
            def spec(d):
                return str(float(d['cap']))+d['unit'] if d.get('cap') and d.get('unit') else ''
            row['size']=spec(row)
            f['size']=spec(f)
            print(engine,row['file'],round(time.monotonic()-start,2),'s',end=' ')
            for k,counts in counters.items():
                if not row[k]:
                    continue
                category=1 if not f.get(k) else 0 if f[k]==row[k] else 2
                counts[category]+=1
                print(k,('正确','漏读','错写')[category],end=' ')
            print()
        for k,(ok,miss,err) in counters.items():
            n=ok+miss+err
            if n:
                print(f'{k} n={n} 正确 {ok/n:.1%} 漏读 {miss/n:.1%} 错写 {err} 条')
if __name__=='__main__':
    measure(Path(sys.argv[1]))
