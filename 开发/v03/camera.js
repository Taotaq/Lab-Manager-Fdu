// Only request camera access after the explicit camera action.
function releaseCamera(){
 const stream=$('liveVideo')?.srcObject;
 stream?.getTracks().forEach(track=>track.stop())
}
function startCamera(){
 if(!navigator.mediaDevices?.getUserMedia)return $('camera').click();
 openModal('camera','拍摄试剂标签',`<video id="liveVideo" playsinline autoplay muted style="display:block;width:100%;max-height:58vh;background:#142843;border-radius:10px"></video>
 <p id="camHint">请允许使用摄像头，将一瓶试剂的标签对准镜头。</p>`,
 btn('close','取消')+btn('photo:snap','拍摄并识别','camera','primary','disabled id="snap"'),true);
 const video=$('liveVideo');
 navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}})
 .then(stream=>{
  if(!video.isConnected){stream.getTracks().forEach(t=>t.stop());return}
  video.onloadeddata=()=>{if(video.isConnected){$('snap').disabled=false;$('camHint').textContent='保持标签清晰，避开反光区域。'}};
  video.srcObject=stream
 }).catch(()=>{
  if(!video.isConnected)return;
  closeModal();toast('摄像头不可用，请检查权限或选择已有照片')
 })
}
async function snapLabel(){
 const v=$('liveVideo'),canvas=document.createElement('canvas');
 canvas.width=v.videoWidth;canvas.height=v.videoHeight;
 canvas.getContext('2d').drawImage(v,0,0);
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.95));
 closeModal();
 if(!blob)return toast('拍摄失败，请重试');
 return uploadPhotos([new File([blob],'标签-'+Date.now()+'.jpg',{type:'image/jpeg'})])
}
window.addEventListener('pagehide',releaseCamera)
