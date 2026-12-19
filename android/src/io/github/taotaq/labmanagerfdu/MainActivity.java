package io.github.taotaq.labmanagerfdu;

import android.Manifest;
import android.app.Activity;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.*;
import android.net.Uri;
import android.os.*;
import android.util.Base64;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.util.*;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://lab-manager-fdu.auburnmonk4.chatgpt.site";
    private static final String XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    private static final int PICK=11, SAVE=12, CAMERA=13;
    private WebView web;
    private ProgressBar progress;
    private LinearLayout offline;
    private ValueCallback<Uri[]> picker;
    private PermissionRequest pendingCamera;
    private WebMessagePort port;
    private boolean campusPending;
    private ByteArrayOutputStream buffer;
    private String filename;
    private byte[] pendingSave;
    private boolean failed, active, multi;
    private String script;

    private boolean trusted(Uri u) {
        return u != null && ORIGIN.equals(u.getScheme()+"://"+u.getEncodedAuthority());
    }

    private boolean home(Uri u) {
        return trusted(u) && "/".equals(u.getPath());
    }

    private boolean connectedPage() {
        return !failed && web != null && web.getUrl()!=null && home(Uri.parse(web.getUrl()));
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root=new FrameLayout(this);
        root.setBackgroundColor(0xff0a3282);
        if (Build.VERSION.SDK_INT>=30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v,w)->{
                Insets i=w.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
                v.setPadding(i.left,i.top,i.right,i.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        web=new WebView(this);
        web.setBackgroundColor(0xfff4f7fc);
        root.addView(web);
        offline=new LinearLayout(this);
        offline.setGravity(Gravity.CENTER);
        offline.setOrientation(LinearLayout.VERTICAL);
        offline.setBackgroundColor(0xfff4f7fc);
        offline.setPadding(44,32,44,32);
        TextView heading=new TextView(this);
        heading.setText("Lab Manager Fdu");
        heading.setTypeface(Typeface.SERIF,Typeface.BOLD);
        heading.setTextSize(27);
        heading.setTextColor(0xff0a3282);
        offline.addView(heading);
        TextView message=new TextView(this);
        message.setGravity(Gravity.CENTER);
        message.setPadding(0,36,0,44);
        message.setTextSize(16);
        message.setText("暂时无法连接共享台账\n请检查网络或系统 WebView 后重试");
        offline.addView(message);
        Button retry=new Button(this);
        retry.setText("重新连接");
        retry.setOnClickListener(v->load());
        offline.addView(retry);
        Button browser=new Button(this);
        browser.setText("在系统浏览器中继续");
        browser.setOnClickListener(v->openBrowser());
        offline.addView(browser);
        Button copy=new Button(this);
        copy.setText("复制共享台账网址");
        copy.setOnClickListener(v->{
            getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Lab Manager Fdu",ORIGIN+"/"));
            toast("网址已复制");
        });
        offline.addView(copy);
        offline.setVisibility(View.GONE);
        root.addView(offline);
        progress=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        root.addView(progress,new FrameLayout.LayoutParams(-1,(int)(4*getResources().getDisplayMetrics().density),Gravity.TOP));
        setContentView(root);

        try(BufferedReader r=new BufferedReader(new InputStreamReader(getAssets().open("mobile.js"),"UTF-8"))){
            StringBuilder js=new StringBuilder();
            for(String line;(line=r.readLine())!=null;) js.append(line).append('\n');
            script=js.toString();
        } catch(IOException e){throw new IllegalStateException(e);}
        WebSettings settings=web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptEnabled(true);
        settings.setGeolocationEnabled(false);
        settings.setSupportMultipleWindows(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){
                return !home(req.getUrl());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest req){
                Uri u=req.getUrl();
                if(trusted(u)){
                    String path=u.getPath();
                    if(!req.isForMainFrame()&&path.startsWith("/api/"))return null;
                    if(home(u)||(!req.isForMainFrame()&&path.matches("/ui/[A-Za-z0-9_.-]+"))){
                        String file=home(u)?"lab.html":path.substring(1);
                        String type=file.endsWith(".js")?"application/javascript":file.endsWith(".png")?"image/png":
                            file.endsWith(".css")?"text/css":file.endsWith(".ttf")?"font/ttf":
                            file.endsWith(".html")?"text/html":"application/octet-stream";
                        Map<String,String> headers=new HashMap<>();
                        headers.put("Cache-Control","no-store");
                        headers.put("X-Content-Type-Options","nosniff");
                        String connections=file.equals("ui/worker.min.js")?"connect-src 'self' data:; ":"connect-src 'self' blob:; ";
                        headers.put("Content-Security-Policy",connections+"default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'");
                        try{return new WebResourceResponse(type,null,200,"OK",headers,getAssets().open(file));}
                        catch(IOException missing){return new WebResourceResponse("text/plain","UTF-8",null);}
                    }
                }
                return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
            }
            @Override public void onPageStarted(WebView v,String url,Bitmap icon){
                closeChannel();
            }
            @Override public void onReceivedError(WebView v,WebResourceRequest req,WebResourceError err){
                if(req.isForMainFrame())showError();
            }
            @Override public void onReceivedHttpError(WebView v,WebResourceRequest req,WebResourceResponse res){
                if(req.isForMainFrame())showError();
            }
            @Override public void onPageFinished(WebView v,String url){
                if(!connectedPage()||!url.equals(v.getUrl())||port!=null)return;
                v.evaluateJavascript(script,ignored->{
                    if(!connectedPage()||port!=null)return;
                    WebMessagePort[] pair=v.createWebMessageChannel();
                    port=pair[0];
                    port.setWebMessageCallback(new WebMessagePort.WebMessageCallback(){
                        @Override public void onMessage(WebMessagePort p,WebMessage msg){
                            if(connectedPage()&&p==port)receive(msg.getData());
                        }
                    });
                    v.postWebMessage(new WebMessage("lab-port-v1",new WebMessagePort[]{pair[1]}),Uri.parse(ORIGIN));
                    v.postDelayed(()->{
                        if(connectedPage())v.evaluateJavascript("!!document.querySelector('#login, .workspace, #companion, #connect')",ok->{
                            if("false".equals(ok)&&connectedPage())showError();
                        });
                    },8000);
                });
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public void onProgressChanged(WebView v,int percent){
                progress.setProgress(percent);
                progress.setVisibility(percent>=100||failed?View.GONE:View.VISIBLE);
            }
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> result,FileChooserParams params){
                if(!connectedPage()||!active||picker!=null){result.onReceiveValue(null);return true;}
                String accept=Arrays.toString(params.getAcceptTypes()).toLowerCase(Locale.ROOT);
                boolean excel=accept.contains("xlsx")||accept.contains("sheet")||accept.contains("excel");
                multi=!excel&&params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE;
                Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(excel?XLSX:"image/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE,multi);
                if(!excel)intent.putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"image/jpeg","image/png","image/webp"});
                picker=result;
                try{startActivityForResult(intent,PICK);}
                catch(ActivityNotFoundException e){picker=null;result.onReceiveValue(null);toast("未找到系统文件选择器");}
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest req){
                if(!active||!connectedPage()||!trusted(req.getOrigin())||pendingCamera!=null||
                   !Arrays.asList(req.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)){
                    req.deny();return;
                }
                if(checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED)
                    req.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                else{
                    pendingCamera=req;
                    requestPermissions(new String[]{Manifest.permission.CAMERA},CAMERA);
                }
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest req){
                if(req==pendingCamera)pendingCamera=null;
            }
        });
        load();
    }

    private void load(){failed=false;offline.setVisibility(View.GONE);web.loadUrl(ORIGIN+"/");}
    private void openBrowser(){
        try { startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(ORIGIN+"/")).addCategory(Intent.CATEGORY_BROWSABLE)); }
        catch (ActivityNotFoundException e) {
            getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Lab Manager Fdu",ORIGIN+"/"));
            toast("未找到系统浏览器，已复制共享台账网址");
        }
    }
    private void showError(){failed=true;offline.setVisibility(View.VISIBLE);progress.setVisibility(View.GONE);}
    private void toast(String s){Toast.makeText(this,s,Toast.LENGTH_SHORT).show();}
    private void closeChannel(){
        if(port!=null){port.close();port=null;}
        buffer=null;
    }
    private void notifyWeb(String s){
        if(port!=null)port.postMessage(new WebMessage(s));else toast(s);
    }

    // Only permit bounded XLSX data. The destination always comes from the system picker.
    private void receive(String s){
        if(s==null)return;
        if(s.startsWith("campus:")){
            if(!active||campusPending||s.length()>48000){notifyWeb("campus:");return;}
            campusPending=true;
            WebMessagePort source=port;
            new Thread(()->{
                final String answer=Campus.request(s.substring(7));
                runOnUiThread(()->{
                    campusPending=false;
                    if(source==port&&connectedPage())notifyWeb("campus:"+answer);
                });
            }).start();
            return;
        }
        if(pendingSave!=null)return;
        if(s.equals("browser")&&active){openBrowser();return;}
        try{
            if(s.startsWith("name:")){
                filename=s.substring(5).replaceAll("[^\\p{L}\\p{N} ._-]","_");
                if(filename.length()>90||!filename.endsWith(".xlsx"))throw new IOException();
                buffer=new ByteArrayOutputStream();
            }else if(buffer!=null&&s.startsWith("data:")){
                if(s.length()>65541)throw new IOException();
                buffer.write(Base64.decode(s.substring(5),Base64.NO_WRAP));
                if(buffer.size()>12*1024*1024)throw new IOException();
            }else if(buffer!=null&&s.equals("save")){
                byte[] data=buffer.toByteArray();buffer=null;
                if(!active||data.length<4||data[0]!=80||data[1]!=75)throw new IOException();
                pendingSave=data;
                startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(XLSX).putExtra(Intent.EXTRA_TITLE,filename),SAVE);
            }
        }catch(IOException|RuntimeException e){buffer=null;pendingSave=null;notifyWeb("无法导出，请重试");}
    }
    private boolean readable(Uri uri){
        return uri!=null&&"content".equals(uri.getScheme())&&
            checkUriPermission(uri,android.os.Process.myPid(),android.os.Process.myUid(),Intent.FLAG_GRANT_READ_URI_PERMISSION)==PackageManager.PERMISSION_GRANTED;
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        boolean ok=result==RESULT_OK&&data!=null;
        if(request==PICK&&picker!=null){
            ArrayList<Uri> list=new ArrayList<>();
            if(ok&&connectedPage()){
                ClipData clip=data.getClipData();
                if(multi&&clip!=null){
                    for(int i=0;i<clip.getItemCount()&&i<21;i++){
                        Uri u=clip.getItemAt(i).getUri();
                        if(readable(u))list.add(u);
                    }
                }else if(readable(data.getData()))list.add(data.getData());
            }
            ValueCallback<Uri[]> cb=picker;picker=null;
            if(ok&&list.isEmpty())toast("没有权限读取该文件");
            cb.onReceiveValue(list.isEmpty()?null:list.toArray(new Uri[0]));
        }else if(request==SAVE){
            byte[] bytes=pendingSave;pendingSave=null;
            Uri target=ok?data.getData():null;
            if(target==null||!"content".equals(target.getScheme())||bytes==null){notifyWeb("已取消导出");return;}
            new Thread(()->{
                boolean saved=false;
                try(OutputStream out=getContentResolver().openOutputStream(target,"wt")){
                    if(out!=null){out.write(bytes);out.flush();saved=true;}
                }catch(IOException|RuntimeException e){saved=false;}
                String msg=saved?"Excel 已保存":"无法保存，请重试";
                runOnUiThread(()->{if(!isDestroyed())notifyWeb(msg);});
            }).start();
        }
    }
    @Override public void onRequestPermissionsResult(int code,String[] names,int[] results){
        super.onRequestPermissionsResult(code,names,results);
        if(code==CAMERA&&pendingCamera!=null){
            PermissionRequest req=pendingCamera;pendingCamera=null;
            if(connectedPage()&&results.length>0&&results[0]==PackageManager.PERMISSION_GRANTED)
                req.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else req.deny();
        }
    }
    @Override public void onBackPressed(){
        if(!connectedPage()){super.onBackPressed();return;}
        web.evaluateJavascript("!!(window.LabMobile && LabMobile.back())",done->{
            if(!"true".equals(done)&&!isDestroyed())moveTaskToBack(true);
        });
    }
    @Override protected void onResume(){
        super.onResume();active=true;
        web.onResume();
        if(connectedPage())web.evaluateJavascript("window.LabMobile?.resume()",null);
    }
    @Override protected void onPause(){
        active=false;
        if(connectedPage()&&pendingCamera==null)web.evaluateJavascript("window.LabMobile?.pause()",null);
        web.onPause();CookieManager.getInstance().flush();super.onPause();
    }
    @Override protected void onDestroy(){
        closeChannel();
        if(picker!=null)picker.onReceiveValue(null);
        if(pendingCamera!=null)pendingCamera.deny();
        web.stopLoading();web.destroy();web=null;super.onDestroy();
    }
}
