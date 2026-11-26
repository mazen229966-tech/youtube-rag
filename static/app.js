const form = document.querySelector('#ingest-form'), chatForm = document.querySelector('#chat-form');
const url = document.querySelector('#url'), question = document.querySelector('#question');
const ingestButton = document.querySelector('#ingest-btn'), send = document.querySelector('#send');
const messages = document.querySelector('#messages'), empty = document.querySelector('#empty');
const chatBody = document.querySelector('#chat-body');
let videoId = null, history = [], busy = false, timer;
function toast(message) { const el = document.querySelector('#toast'); el.textContent = message; el.classList.add('show'); clearTimeout(timer); timer = setTimeout(() => el.classList.remove('show'), 6500); }
async function post(path, body) {
  const response = await fetch(path, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});
  let data; try { data = await response.json(); } catch { throw new Error('حدث خطأ غير متوقع في الخادم.'); }
  if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'تعذر تنفيذ الطلب. تحقق من المدخلات.');
  return data;
}
function addMessage(role, text, sources=[]) {
  const element = document.createElement('div'); element.className = `message ${role}`;
  const content = document.createElement('div'); content.textContent = text; element.appendChild(content);
  if (sources.length) { const list = document.createElement('div'); list.className = 'sources'; const title = document.createElement('div'); title.textContent = 'المقاطع المسترجعة:'; list.appendChild(title); sources.forEach((source,i) => { const a = document.createElement('a'); const s = source.start; a.href = source.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = `[${i+1}] ${Math.floor(s/60)}:${String(s%60).padStart(2,'0')} ↗`; list.appendChild(a); }); element.appendChild(list); }
  messages.appendChild(element); chatBody.scrollTop = chatBody.scrollHeight; return element;
}
form.addEventListener('submit', async e => {
  e.preventDefault(); if (busy) return; busy = true; ingestButton.disabled = true; ingestButton.firstElementChild.textContent = 'جارٍ تحليل الفيديو...'; send.disabled = true; question.disabled = true;
  try { const data = await post('/api/ingest', {url:url.value}); videoId = data.video_id; history = []; messages.replaceChildren(); empty.hidden = false; document.querySelector('#video-placeholder').hidden = true; document.querySelector('#video-details').hidden = false; document.querySelector('#thumbnail').src = `https://i.ytimg.com/vi/${data.video_id}/hqdefault.jpg`; document.querySelector('#video-link').href = data.url; document.querySelector('#chunk-info').textContent = `${data.chunks} مقطع مفهرس${data.language ? ' · '+data.language : ''}`; toast('الفيديو جاهز! يمكنك الآن طرح أسئلتك.'); }
  catch (err) { toast(err.message || 'تعذر الاتصال بالخادم.'); }
  finally { busy = false; ingestButton.disabled = false; ingestButton.firstElementChild.textContent = 'تحليل الفيديو'; question.disabled = !videoId; send.disabled = !videoId; }
});
chatForm.addEventListener('submit', async e => {
  e.preventDefault(); const text = question.value.trim(); if (!videoId || !text || busy) return;
  busy = true; question.value = ''; question.disabled = true; send.disabled = true; ingestButton.disabled = true; empty.hidden = true; addMessage('user', text);
  const loading = document.createElement('div'); loading.className = 'thinking'; loading.textContent = 'جارٍ البحث في الفيديو وصياغة الإجابة...'; messages.appendChild(loading); chatBody.scrollTop = chatBody.scrollHeight;
  try { const data = await post('/api/chat', {video_id:videoId, question:text, history:history.slice(-8)}); loading.remove(); addMessage('assistant', data.answer, data.sources); history.push({role:'user',content:text}, {role:'assistant',content:data.answer}); }
  catch(err) { loading.remove(); addMessage('assistant', 'لم أتمكن من الإجابة الآن. ' + (err.message || 'تحقق من الاتصال بالخادم.')); }
  finally { busy = false; question.disabled = false; send.disabled = false; ingestButton.disabled = false; question.focus(); }
});
document.querySelectorAll('.suggestion').forEach(button => button.addEventListener('click', () => { if (!videoId) { toast('أضف رابط الفيديو أولًا.'); return; } question.value = button.firstChild.textContent.trim(); chatForm.requestSubmit(); }));
