// Opaque-origin artifacts cannot write the clipboard. The host offers a real, explicit
// click instead; never grant the artifact same-origin access or clipboard read access.
//
// What the page may do (the script below, put into every share page):
//   - navigator.clipboard.write(items) is wrapped, never replaced: the native object and every other
//     method (read, readText, writeText) stay exactly as the browser gave them, and anything that is not
//     exactly one PNG item is handed straight to the browser's own write.
//   - window.classgrid.copyImage(blob) is the explicit way, independent of the wrapper.
//   - One request at a time: a second copy while one is waiting is refused, not queued.
// The host answers with { __cg: "copy-png-result", id, ok, error } and the page matches it by id.
export const MAX_CLIPBOARD_IMAGE = 16 * 1024 * 1024;
/** A PNG wider or taller than this is refused (the browser's own limit for a canvas-sized image). */
export const MAX_CLIPBOARD_SIDE = 16384;
/** How long the host keeps a copy request open before it gives up (the page's own timer is the same). */
export const COPY_TIMEOUT_MS = 45000;
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

export const IMAGE_CLIPBOARD_SCRIPT = String.raw`(function(){
var pending=null,next=0;
function nativeClipboard(){try{return navigator.clipboard||null;}catch(e){return null;}}
var clip=nativeClipboard();
var nativeWrite=clip&&typeof clip.write==='function'?clip.write:null;
function settle(id,ok,error){
  if(!pending||pending.id!==id)return;
  var p=pending;pending=null;clearTimeout(p.timer);
  if(ok)p.resolve();else p.reject(new Error(error||'Copy failed.'));
}
function send(items,explicit){
  return new Promise(function(resolve,reject){
    if(!navigator.userActivation||!navigator.userActivation.isActive)return reject(new Error('Click Copy image to copy.'));
    var item=items&&items.length===1?items[0]:null;
    var types=item&&item.types?Array.prototype.slice.call(item.types):[];
    var pngOnly=types.length===1&&types[0]==='image/png';
    if(!pngOnly){
      if(explicit)return reject(new Error('Only one PNG image can be copied.'));
      if(nativeWrite)return Promise.resolve(nativeWrite.call(clip,items)).then(resolve,reject);
      return reject(new Error('Only one PNG image can be copied.'));
    }
    if(pending)return reject(new Error('A copy is already in progress.'));
    Promise.resolve(item.getType('image/png')).then(function(blob){
      if(!(blob instanceof Blob)||blob.type!=='image/png')throw new Error('Only one PNG image can be copied.');
      if(blob.size>16777216)throw new Error('PNG must be at most 16 MB.');
      return blob.arrayBuffer();
    }).then(function(buffer){
      var id=++next;
      var timer=setTimeout(function(){settle(id,false,'Copy request expired.');},45000);
      pending={id:id,resolve:resolve,reject:reject,timer:timer};
      parent.postMessage({__cg:'copy-png',id:id,buffer:buffer},'*',[buffer]);
    }).catch(reject);
  });
}
if(!window.ClipboardItem)window.ClipboardItem=function(data){this.types=Object.keys(data);this.getType=function(type){return Promise.resolve(data[type]);};};
if(clip){
  try{Object.defineProperty(clip,'write',{configurable:true,writable:true,value:function(items){return send(items,false);}});}
  catch(e){try{clip.write=function(items){return send(items,false);};}catch(x){}}
}else{
  try{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write:function(items){return send(items,false);}}});}catch(e){}
}
window.classgrid=window.classgrid||{};
window.classgrid.copyImage=function(blob){
  if(!(blob instanceof Blob)||blob.type!=='image/png')return Promise.reject(new Error('Only one PNG image can be copied.'));
  if(blob.size>16777216)return Promise.reject(new Error('PNG must be at most 16 MB.'));
  return send([new ClipboardItem({'image/png':blob})],true);
};
addEventListener('message',function(e){
  var d=e.data;
  if(e.source!==parent||!d||d.__cg!=='copy-png-result'||typeof d.id!=='number')return;
  settle(d.id,!!d.ok,d.error);
});
})();`;

/** The size a PNG says it has in its IHDR chunk, or null when the bytes are not a PNG we accept. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 33) return null;
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) if (bytes[i] !== PNG_SIGNATURE[i]) return null;
  // the first chunk must be IHDR, 13 bytes long
  if (bytes[8] !== 0 || bytes[9] !== 0 || bytes[10] !== 0 || bytes[11] !== 13) return null;
  if (bytes[12] !== 73 || bytes[13] !== 72 || bytes[14] !== 68 || bytes[15] !== 82) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (!width || !height || width > MAX_CLIPBOARD_SIDE || height > MAX_CLIPBOARD_SIDE) return null;
  return { width, height };
}

/** Checks a copy request from the page. Anything odd, or not one PNG of a sane size, is null. */
export function readClipboardImage(data: unknown): { id: number; blob: Blob; width: number; height: number } | null {
  if (!data || typeof data !== "object") return null;
  const d = data as { __cg?: unknown; id?: unknown; buffer?: unknown };
  if (d.__cg !== "copy-png" || !Number.isSafeInteger(d.id) || (d.id as number) < 1) return null;
  if (!(d.buffer instanceof ArrayBuffer)) return null;
  if (d.buffer.byteLength < 33 || d.buffer.byteLength > MAX_CLIPBOARD_IMAGE) return null;
  const size = pngSize(new Uint8Array(d.buffer));
  if (!size) return null;
  return { id: d.id as number, blob: new Blob([d.buffer], { type: "image/png" }), width: size.width, height: size.height };
}
