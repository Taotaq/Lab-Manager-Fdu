"""Build the release APK with JDK 17 and Android SDK build-tools 35.0.0."""
import os, sys, subprocess, secrets, tempfile, hashlib, zipfile
from pathlib import Path

root=Path(__file__).resolve().parent
sdk=Path(os.getenv("ANDROID_HOME",Path.home()/"Android/Sdk"))
bt=Path(os.getenv("LAB_BUILD_TOOLS",sdk/"build-tools/35.0.0"))
platform=Path(os.getenv("LAB_ANDROID_JAR",sdk/"platforms/android-35/android.jar"))
jdk=Path(os.environ["JAVA_HOME"])/"bin"
suffix=".exe" if os.name=="nt" else ""
java=jdk/("java"+suffix)
private=Path(os.getenv("LAB_ANDROID_SIGNING",Path.home()/".lab-manager-fdu-signing")).resolve()
if private.is_relative_to(root.parent):
    raise SystemExit("Keep signing files outside the source repository.")
key=private/"release.p12"
pw=private/"password.txt"
def run(*args):
    subprocess.run(list(map(str,args)),cwd=root,check=True)

if "--new-key" in sys.argv:
    if key.exists() or pw.exists():
        raise SystemExit("Signing material already exists. Build without --new-key.")
    private.mkdir(mode=0o700,parents=True,exist_ok=True)
    pw.write_text(secrets.token_urlsafe(36),encoding="ascii")
    pw.chmod(0o600)
    run(jdk/("keytool"+suffix),"-genkeypair","-keystore",key,"-storetype","PKCS12","-alias","lab",
        "-keyalg","RSA","-keysize","3072","-validity","12000","-dname","CN=Lab Manager Fdu Project",
        "-storepass:file",pw,"-noprompt")
if not key.exists() or not pw.exists():
    raise SystemExit("Missing release signing files. Use --new-key once for a new application.")
out=root/"build"
out.mkdir(exist_ok=True)
apk=out/"Lab-Manager-Fdu-0.3.2.apk"
with tempfile.TemporaryDirectory() as tmp:
    t=Path(tmp)
    classes=t/"classes"
    classes.mkdir()
    run(bt/("aapt2"+suffix),"compile","--dir","res","-o",t/"res.zip")
    import shutil
    assets=t/"assets"
    shutil.copytree(root/"assets",assets)
    cloud=root.parent/"cloud"
    shutil.copytree(cloud/"public/ui",assets/"ui")
    main=assets/"ui/main.js"
    start="guarded(async()=>{if(await refresh())render()})"
    source=main.read_text(encoding="utf8")
    assert source.count(start)==1
    main.write_text(source.replace(start,""),encoding="utf8")
    ocr=assets/"ui/cloud.js"
    src=ocr.read_text(encoding="utf8")
    # Android WebView does not always route nested worker importScripts through
    # the host asset loader. Include the engine in the worker, pass languages as bytes.
    worker=assets/"ui/worker.min.js"
    core=assets/"ui/tesseract-core-lstm.wasm.js"
    import base64, json
    trained={}
    for name in ("chi_sim","eng"):
        f=assets/("ui/"+name+".traineddata.gz")
        trained[f.name]=base64.b64encode(f.read_bytes()).decode()
        f.unlink()
    loader="""(() => {
      const trained=%s;
      const fetchOriginal=self.fetch.bind(self);
      self.fetch=(url,opts)=>{
        const lang=trained[String(url).split('/').pop()];
        if(typeof lang!=='string')return fetchOriginal(url,opts);
        const decoded=atob(lang), bytes=new Uint8Array(decoded.length);
        for(let i=0;i<bytes.length;i++)bytes[i]=decoded.charCodeAt(i);
        return Promise.resolve(new Response(bytes));
      };
    })();\n""" % json.dumps(trained)
    worker.write_bytes(loader.encode()+core.read_bytes()+b"\n;\n"+worker.read_bytes())
    core.unlink()
    src=src.replace("workerBlobURL:false", "cacheMethod:'none',workerBlobURL:false")
    ocr.write_text(src,encoding="utf8")
    html=(cloud/"worker/lab.html").read_text(encoding="utf8")
    html=html.replace('</body>', '<script src="/ui/companion.js"></script></body>')
    (assets/"lab.html").write_text(html,encoding="utf8")
    (assets/"ui/companion.js").write_bytes((assets/"companion.js").read_bytes())
    run(bt/("aapt2"+suffix),"link","-o",t/"raw.apk","-I",platform,
        "--manifest","AndroidManifest.xml","-A",assets,t/"res.zip")
    run(jdk/("javac"+suffix),"-encoding","UTF-8","-source","8","-target","8",
        "-bootclasspath",platform,"-classpath",bt/"core-lambda-stubs.jar","-d",classes,*root.rglob("src/**/*.java"))
    run(java,"-cp",bt/"lib/d8.jar","com.android.tools.r8.D8","--release","--min-api","26",
        "--lib",platform,"--output",t,*classes.rglob("*.class"))
    with zipfile.ZipFile(t/"raw.apk") as src, zipfile.ZipFile(t/"app.apk","w",compression=zipfile.ZIP_DEFLATED) as z:
        for item in src.infolist():
            z.writestr(item.filename,src.read(item),compress_type=item.compress_type)
        z.write(t/"classes.dex","classes.dex")
    run(bt/("zipalign"+suffix),"-f","4",t/"app.apk",t/"aligned.apk")
    tool=[java,"-jar",bt/"lib/apksigner.jar"]
    run(*tool,"sign","--ks",key,"--ks-pass","file:"+str(pw),"--ks-key-alias","lab",
        "--v4-signing-enabled","false","--out",apk,t/"aligned.apk")
    run(*tool,"verify","--verbose","--print-certs",apk)
    run(bt/("zipalign"+suffix),"-c","4",apk)
s=hashlib.sha256(apk.read_bytes()).hexdigest()+"  "+apk.name+"\n"
apk.with_suffix(".apk.sha256").write_text(s,encoding="ascii")
print(s)
