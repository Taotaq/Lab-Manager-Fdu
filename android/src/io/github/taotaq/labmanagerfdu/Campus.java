package io.github.taotaq.labmanagerfdu;

import java.io.*;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

/** One campus endpoint. Never forward credentials on redirects or log provider errors. */
final class Campus {
    private static final String ENDPOINT="https://console.cfff.fudan.edu.cn/token/v1/chat/completions";
    static String request(String json){
        HttpsURLConnection conn=null;
        try {
            JSONObject req=new JSONObject(json);
            JSONObject body=req.getJSONObject("body");
            String key=req.getString("key"), model=body.getString("model");
            if(!req.getBoolean("confirmed")||!"cfff".equals(req.getString("provider"))||
                !key.matches("[!-~]{12,512}")||
                !(model.equals("deepseek-v4-flash")||model.equals("glm-5.3-flash")||model.equals("qwen3.8-27b"))||
                !(body.getJSONArray("messages").getJSONObject(0).get("content") instanceof String))return "";
            conn=(HttpsURLConnection)new URL(ENDPOINT).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(35000);
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type","application/json");
            conn.setRequestProperty("Authorization","Bearer "+key);
            try(OutputStream out=conn.getOutputStream()){out.write(body.toString().getBytes("UTF-8"));}
            if(conn.getResponseCode()!=200)return "";
            try(InputStream in=conn.getInputStream()){
                ByteArrayOutputStream bytes=new ByteArrayOutputStream();
                byte[] buf=new byte[4096];
                int n;
                while((n=in.read(buf))!=-1){
                    if(bytes.size()+n>65536)return "";
                    bytes.write(buf,0,n);
                }
                String text=new JSONObject(bytes.toString("UTF-8")).getJSONArray("choices")
                    .getJSONObject(0).getJSONObject("message").getString("content");
                return text.contains(key)?"":text;
            }
        } catch(Exception ignored){return "";}
        finally {if(conn!=null)conn.disconnect();}
    }
}
