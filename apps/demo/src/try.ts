import '@fontsource-variable/unbounded';
import '@fontsource-variable/hanken-grotesk';
import './style.css';
import './try.css';
import HoloHand from 'holohand';

// Exposed for console tinkering and tests, same as the script-tag build.
(window as unknown as { HoloHand: typeof HoloHand }).HoloHand = HoloHand;

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const origin = location.origin;
const site = location.origin + import.meta.env.BASE_URL.replace(/\/$/, ''); // where holohand.js and mediapipe/ live

// Bookmarklet: loads holohand.js from this deployment; a second click pauses / resumes.
const bm = `(()=>{if(window.HoloHand){HoloHand.toggle();return}var o='${site}',s=document.createElement('script');s.src=o+'/holohand.js';s.crossOrigin='anonymous';s.onload=function(){HoloHand.start({assetsBase:o+'/mediapipe/'})};s.onerror=function(){alert('This site blocks outside scripts, so HoloHand cannot run here.')};document.documentElement.appendChild(s)})()`;
$<HTMLAnchorElement>('#bookmarklet').href = 'javascript:' + encodeURIComponent(bm);
$('#bookmarklet').addEventListener('click', (e) => { e.preventDefault(); $('.hint').textContent = 'Drag it to the bookmarks bar, then click it on any site.'; });

const snippet = `<script src="${site}/holohand.js" data-autostart></script>`;
$('#snippet').textContent = snippet;
$('#copy').addEventListener('click', async (e) => {
  const b = e.currentTarget as HTMLElement;
  const ok = await navigator.clipboard?.writeText(snippet).then(() => true, () => false);
  b.textContent = ok ? 'Copied' : 'Select and copy';
  setTimeout(() => (b.textContent = 'Copy snippet'), 2000);
});

let started = false;
async function hands() {
  if (started) return;
  started = true;
  $('#hands').textContent = 'Starting camera…';
  const delegate = new URLSearchParams(location.search).get('delegate') === 'CPU' ? 'CPU' : undefined;
  // The click was the consent, so skip the library's own explainer.
  const status = await HoloHand.start({ assetsBase: import.meta.env.BASE_URL + 'mediapipe/', delegate, explainer: false });
  started = status === 'running';
  $('#hands').textContent = started ? 'Hand control on' : 'Turn on hand control';
}
$('#hands').addEventListener('click', hands);

const frame = $<HTMLIFrameElement>('#frame'), box = $('#sandbox');
document.querySelectorAll<HTMLButtonElement>('[data-sample]').forEach((b) =>
  b.addEventListener('click', () => {
    frame.src = import.meta.env.BASE_URL + b.dataset.sample!;
    $('#sandbox-title').textContent = b.textContent || 'Sample page';
    box.hidden = false;
    hands();
  }),
);
frame.addEventListener('load', () => frame.contentWindow?.focus());
$('#close').addEventListener('click', () => { box.hidden = true; frame.src = 'about:blank'; });

$('#url-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const url = $<HTMLInputElement>('#url').value.trim();
  if (!/^https?:\/\//i.test(url)) return;
  const u = new URL(url);
  if (u.origin === origin) {
    frame.src = u.href;
    box.hidden = false;
    hands();
  } else {
    window.open(u.href, '_blank', 'noopener');
    $('.hint').textContent = 'Now click your HoloHand bookmark in the new tab.';
  }
});
if (new URLSearchParams(location.search).get('sample')) {
  frame.src = import.meta.env.BASE_URL + 'sandbox/' + new URLSearchParams(location.search).get('sample') + '.html';
  box.hidden = false;
  if (new URLSearchParams(location.search).has('hands')) hands();
}
