(() => {
  if (window.LabMobile) return;
  let channel, viewer, downloading = false, visible = true, campusCall;
  addEventListener('message', event => {
    if (event.data === 'lab-port-v1' && event.ports[0] && !channel) {
      channel = event.ports[0];
      channel.onmessage = e => {
        if(e.data.startsWith('campus:')){
          const answer=campusCall;
          campusCall=null;
          const text=e.data.slice(7);
          if(text)answer?.resolve(text);
          else answer?.reject(Error('CFFF 连接失败，请检查校园网、HTTPS 和密钥。'));
          return;
        }
        downloading = false;
        toast(e.data);
      };
    }
  });

  // ExcelJS creates a short-lived object URL. Hand the bytes to Android's document picker.
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.href.startsWith('blob:' + location.origin + '/') || !this.download.endsWith('.xlsx'))
      return click.call(this);
    if (downloading || !channel) return toast('请稍后重试导出');
    downloading = true;
    const name = this.download;
    fetch(this.href).then(r => r.blob()).then(blob => {
      if (!blob.size || blob.size > 12 * 1024 * 1024) throw Error();
      const reader = new FileReader();
      reader.onload = () => {
        const encoded = reader.result.split(',')[1];
        channel.postMessage('name:' + name);
        for (let i = 0; i < encoded.length; i += 65536)
          channel.postMessage('data:' + encoded.slice(i, i + 65536));
        channel.postMessage('save');
      };
      reader.onerror = failed;
      reader.readAsDataURL(blob);
    }).catch(failed);
    function failed() { downloading = false; toast('请缩小导出范围后重试'); }
  };

  // Stay in the authenticated WebView when inspecting a full label.
  document.addEventListener('click', event => {
    const anchor = event.target.closest('.fullLabel');
    if (!anchor) return;
    event.preventDefault();
    const src = new URL(anchor.href);
    if (src.origin !== location.origin || !src.pathname.startsWith('/api/scan/image/')) return;
    viewer = document.createElement('div');
    viewer.style.cssText = 'position:fixed;inset:0;background:#08152b;overflow:auto;z-index:9999;display:grid;align-items:center';
    const img = document.createElement('img');
    img.src = src.href;
    img.alt = '试剂标签原图';
    img.style.cssText = 'width:100%;max-width:none;height:auto';
    img.onclick = () => img.style.width = img.style.width === '100%' ? '230%' : '100%';
    const close = document.createElement('button');
    close.className = 'btn';
    close.textContent = '关闭原图';
    close.style.cssText = 'position:fixed;right:16px;top:16px';
    close.onclick = closePhoto;
    viewer.append(img, close);
    document.body.append(viewer);
  }, true);
  function closePhoto() { viewer?.remove(); viewer = null; }

  async function sync() {
    if (!visible || !navigator.onLine || !window.document.querySelector('.workspace') ||
        typeof db === 'undefined' || !db || busy || modal || viewer || downloading ||
        ['scan','review'].includes(state.page) || document.activeElement.matches('input,select,textarea')) return;
    const current = db, page = state.page;
    try {
      const updated = await api('state');
      if (!visible || busy || viewer || modal || current !== db || page !== state.page ||
          document.activeElement.matches('input,select,textarea')) return;
      if (!updated.user || updated.user.name !== person) return login(false);
      if (JSON.stringify(updated.bottles.filter(b=>!b.archived)) === JSON.stringify(db.bottles) &&
          JSON.stringify(updated.bottles.filter(b=>b.archived)) === JSON.stringify(db.archived) &&
          JSON.stringify(updated.locations) === JSON.stringify(db.locations) &&
          JSON.stringify(updated.accounts) === JSON.stringify(db.accounts)) return;
      await guarded(async () => {
        const offset = document.querySelector('.workspace').scrollTop;
        if (await refresh()) {
          render();
          document.querySelector('.workspace').scrollTop = offset;
        }
      });
    } catch { /* A transient network failure must not discard open input. */ }
  }
  window.LabMobile = {
    campus(payload) {
      if(!channel||campusCall)throw Error('校内连接未就绪，请稍后重试');
      return new Promise((resolve,reject)=>{
        channel.postMessage('campus:'+JSON.stringify(payload));
        campusCall={resolve,reject};
      });
    },
    browser() { channel?.postMessage('browser'); },
    resume() { visible = true; sync(); },
    pause() { visible = false; if (typeof modal !== 'undefined' && modal === 'camera') closeModal(); },
    back() {
      if (viewer) { closePhoto(); return true; }
      if (typeof busy === 'undefined') return false;
      if (busy) { toast('正在处理，请稍候'); return true; }
      if (modal) { cancelReview(); return true; }
      if (document.getElementById('companion')) { exitCompanion(); return true; }
      if (db && state.page !== 'home') { go('home'); return true; }
      return false;
    }
  };
  window.addEventListener('online', sync);
  setInterval(sync, 35000);
})();
