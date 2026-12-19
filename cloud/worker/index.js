import { route } from './api.js'
import html from './lab.html'
export default {
  fetch(req,env) {
    const path=new URL(req.url).pathname
    if (path.startsWith('/api/')) return route(req,env)
    if (path==='/') return new Response(html,{headers:{
      'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
      'Content-Security-Policy':"default-src 'self'; connect-src 'self' blob: https://console.cfff.fudan.edu.cn http://127.0.0.1:18742; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"
    }})
    return env.ASSETS.fetch(req)
  }
}
