"""Generate five independent synthetic labels, report field metrics, then discard."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from samples import label
import subprocess,csv

examples=[
 ('蔗糖','Sucrose','57-50-1','250','g'),
 ('葡萄糖','Glucose','50-99-7','100','g'),
 ('甘油','Glycerol','56-81-5','500','mL'),
 ('尿素','Urea','57-13-6','1','kg'),
 ('氯化钾','Potassium chloride','7447-40-7','50','g')]
root=Path(__file__).resolve().parents[2]
with TemporaryDirectory() as folder,sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome')
    path=Path(folder)/'labels.csv'
    with path.open('w',encoding='utf8',newline='') as f:
        writer=csv.writer(f)
        writer.writerow(['file','name','cas','cap','unit'])
        for i,(name,en,cas,cap,unit) in enumerate(examples):
            file=str(i)+'.png'
            (path.parent/file).write_bytes(label(browser,name,en,cas,cap+' '+unit))
            writer.writerow([file,name,cas,cap,unit])
    browser.close()
    subprocess.run([root/'.venv/Scripts/python.exe','-X','utf8',Path(__file__).with_name('evaluate_labels.py'),path],check=True)
