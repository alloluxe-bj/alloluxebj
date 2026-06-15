// Client-side handler: listens to messages from the Web Push service worker
// and plays an immediate French vocal alert (TTS MP3 if available, else
// browser SpeechSynthesis fallback). Idempotent — initialize once at root.
let installed = false;
let lastTextAt = 0;
let lastText = "";

function speakFr(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    const synth = window.speechSynthesis;
    // Cancel any pending utterance to avoid pile-up
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "fr-FR";
    u.rate = 1.05;
    u.pitch = 1.05;
    u.volume = 1;
    // Prefer a female French voice if available
    const voices = synth.getVoices();
    const pick = voices.find((v) => /fr/i.test(v.lang) && /female|femme|amelie|audrey|marie|julie/i.test(v.name))
      ?? voices.find((v) => /fr/i.test(v.lang));
    if (pick) u.voice = pick;
    synth.speak(u);
  } catch { /* noop */ }
}

function playMp3(url: string) {
  try {
    const a = new Audio(url);
    a.volume = 1;
    a.play().catch(() => { /* autoplay blocked — system notif sound handles it */ });
  } catch { /* noop */ }
}

export function installVoiceAlerts() {
  if (installed || typeof window === "undefined") return;
  if (!("serviceWorker" in navigator)) return;
  installed = true;

  navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
    const data: any = event.data || {};
    if (data.type !== "allo-luxe:push-alert") return;
    const text: string = (data.ttsText || `${data.title || ""}. ${data.body || ""}`).trim();
    if (!text) return;
    // Dedup: same alert text fired within 6s is swallowed
    const now = Date.now();
    if (text === lastText && now - lastTextAt < 6000) return;
    lastText = text; lastTextAt = now;

    if (data.audioUrl) playMp3(data.audioUrl);
    else speakFr(text);
  });

  // Warm up voice list (some browsers populate async)
  try { window.speechSynthesis?.getVoices(); } catch { /* noop */ }
}
