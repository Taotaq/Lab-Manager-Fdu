"""Windows launcher for the loopback-only Lab Manager Fdu server."""
import json
import os
import subprocess
from pathlib import Path
import sys
import time
import urllib.request
import webbrowser

ROOT=Path(__file__).resolve().parent
SRC=ROOT/'开发'/'v03'
DATA=ROOT/'本地数据'
PYTHON=ROOT/'.venv'/'Scripts'/'python.exe'
URL='http://127.0.0.1:18742/'
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))

def status():
    try:
        with opener.open(URL+'status',timeout=.75) as response:
            data=json.load(response)
    except OSError:
        return None
    if data.get('service')!='Lab Manager Fdu 0.3':
        raise SystemExit('本机 18742 端口已被其他程序占用。')
    return int(data['pid'])

def start():
    if status() is not None:
        return
    if not PYTHON.exists():
        subprocess.run([sys.executable,'-m','venv',str(ROOT/'.venv')],check=True)
    if subprocess.call([str(PYTHON),'-c','import flask, waitress, openpyxl, defusedxml, PIL, importlib.util; assert importlib.util.find_spec("rapidocr_onnxruntime")'],stderr=subprocess.DEVNULL):
        subprocess.run([str(PYTHON),'-m','pip','install','-r',str(SRC/'requirements.txt')],check=True)
    DATA.mkdir(exist_ok=True)
    with (DATA/'service.log').open('ab') as log:
        worker=subprocess.Popen([str(PYTHON),'-X','utf8',str(SRC/'server.py')],
           cwd=ROOT,env=dict(os.environ,LAB_FDU_DATA=str(DATA),LAB_FDU_PORT='18742'),
           creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0),
           stdin=subprocess.DEVNULL,stdout=log,stderr=log)
    for _ in range(25):
        if status():
            return
        if worker.poll() is not None:
            break
        time.sleep(.2)
    raise SystemExit('启动失败，请查看本地数据文件夹中的 service.log')

if __name__=='__main__':
    if 'stop' in sys.argv:
        pid=status()
        if pid is not None:
            (DATA/f'stop-{pid}.flag').touch()
            for _ in range(30):
                time.sleep(.2)
                if not status():
                    break
            else:
                raise SystemExit('服务尚未停止，请稍后重试。')
        print('本地服务已停止。')
    else:
        start()
        print(URL)
        if '--no-browser' not in sys.argv:
            webbrowser.open(URL)
