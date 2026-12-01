/** MediaRecorder helpers: lightweight audio/webm;codecs=opus (mp4 fallback for Safari). */
export function pickMime() {
  if (!window.MediaRecorder) return '';
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
}
export const extFor = (mime) => (String(mime).includes('mp4') ? 'mp4' : 'webm');
export const baseType = (mime) => String(mime || 'audio/webm').split(';')[0];

export async function getMic() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    throw new Error('This browser cannot record audio. Please use a recent Chrome, Edge, Firefox or Safari.');
  }
  return navigator.mediaDevices.getUserMedia({ audio: true });
}

export function makeRecorder(stream) {
  const mime = pickMime();
  const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32000 });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  return {
    start() { chunks.length = 0; rec.start(1000); },
    stop() {
      return new Promise((resolve) => {
        if (rec.state === 'inactive') return resolve(new Blob(chunks, { type: rec.mimeType || mime }));
        rec.onstop = () => resolve(new Blob(chunks, { type: rec.mimeType || mime }));
        rec.stop();
      });
    },
    get active() { return rec.state === 'recording'; },
  };
}

export const stopStream = (stream) => stream?.getTracks().forEach((t) => t.stop());
