// Runs inside WhatsApp Web (web.whatsapp.com). Injected by the side panel on demand.
// Reads the open chat and fills the message box. It never presses Enter or clicks Send:
// WhatsApp may ban numbers that send automatically, and staff check every reply first.
(() => {
  if (window.__lalunaWhatsappLoaded) return;
  window.__lalunaWhatsappLoaded = true;

  const MAX_MESSAGES = 20;
  const MAX_HOTEL_CHARS = 1200;
  const MAX_GUEST_CHARS = 3000;

  const main = () => document.querySelector("#main");
  const textBox = () => main()?.querySelector('footer [contenteditable="true"]');
  const chatName = () => main()?.querySelector("header span[dir=auto]")?.textContent.trim() || "";
  const cut = (text, max) => (text.length > max ? `${text.slice(0, max)} […]` : text);
  const same = (a, b) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();

  // A message's text, with emojis (pictures with an alt text) kept and line breaks as written.
  function textOf(el) {
    const copy = el.cloneNode(true);
    copy.querySelectorAll("img[alt]").forEach((img) => img.replaceWith(img.alt));
    copy.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
    return copy.textContent.trim();
  }

  // Long messages end in "Read more" ("Đọc thêm" in Vietnamese): open them so the whole text is
  // read. Only these exact words are clicked; if WhatsApp's wording differs, the message is just
  // read shortened.
  function openLongMessages() {
    for (const b of main().querySelectorAll('[role="row"] [role="button"], [role="row"] button'))
      if (/^(read more|đọc thêm)$/i.test(b.textContent.trim().normalize("NFC"))) b.click();
  }

  // The messages loaded in the chat, oldest first. WhatsApp marks no sender in the page: the
  // hotel's bubbles sit on the right, the guest's on the left. Day and time come from
  // data-pre-plain-text: "[10:34 PM, 5/22/2026] Name: ".
  function conversation() {
    const m = main();
    const edges = m.getBoundingClientRect();
    const out = [];
    for (const row of m.querySelectorAll('[role="row"]')) {
      const copyable = row.querySelector("[data-pre-plain-text]");
      const media = row.querySelector("img[src^='blob:'], video, audio, [data-icon*='audio'], [data-icon*='document']");
      if (!copyable && !media) continue; // date lines and WhatsApp's own notices
      const bubble = copyable || media;
      const r = bubble.getBoundingClientRect();
      if (!r.width) continue;
      const from = r.left + r.width / 2 > edges.left + edges.width / 2 ? "hotel" : "guest";
      const when = copyable?.getAttribute("data-pre-plain-text").match(/^\[([^\]]+)\]/)?.[1] || "";
      const textEl = copyable?.querySelector(".selectable-text");
      const text = (textEl && textOf(textEl)) || "(a photo, video, voice message or file, without text)";
      out.push({ from, automatic: false, when, text: cut(text, from === "guest" ? MAX_GUEST_CHARS : MAX_HOTEL_CHARS) });
    }
    return out.slice(-MAX_MESSAGES);
  }

  // The chat's name is a saved contact name or a phone number. Use it as the guest's name only
  // when it looks like a person's name (no digits, at most three words).
  function guestName(name) {
    return name && !/\d/.test(name) && name.split(/\s+/).length <= 3 ? name : "";
  }

  function read() {
    if (!textBox()) throw new Error("Open a chat first: click a guest on the left.");
    openLongMessages();
    const messages = conversation();
    if (!messages.some((m) => m.from === "guest"))
      throw new Error("The guest hasn't written anything in this chat yet (or the messages are not loaded: scroll up in the chat a little).");
    const name = chatName();
    return {
      platform: "WhatsApp",
      ref: name,
      guest: guestName(name),
      info: [["Channel", "WhatsApp chat (no booking details: use what the guest wrote)"]],
      messages,
      lastFrom: messages.at(-1).from,
    };
  }

  // Fills the message box, if it is still the same chat and the box is empty (or still holds the
  // previous draft, unchanged). WhatsApp's box only takes text the way a paste does.
  async function fill({ text, ref, replace }) {
    const box = textBox();
    if (!box) throw new Error("Open the chat first.");
    if (ref && chatName() !== ref) return { otherConversation: true };
    const current = box.innerText.trim();
    if (current && !(replace && same(current, replace))) return { notEmpty: true };
    box.focus();
    if (current) {
      // Ctrl+A inside the box selects its text (WhatsApp's editor ignores a selection set by script),
      // so the paste replaces the previous draft. Ctrl+A cannot send anything.
      box.dispatchEvent(new KeyboardEvent("keydown", { key: "a", code: "KeyA", keyCode: 65, ctrlKey: true, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 100));
    }
    const data = new DataTransfer();
    data.setData("text/plain", text);
    box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 300));
    if (!box.innerText.trim()) throw new Error("WhatsApp did not take the text. Click in the message box and try again.");
    return { filled: true };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg.site !== "whatsapp-inbox") return false;
    (async () => (msg.type === "read" ? read() : msg.type === "fill" ? fill(msg) : null))()
      .then((result) => reply(result ? { ok: true, ...result } : { ok: false, error: "Unknown request." }))
      .catch((e) => reply({ ok: false, error: String(e?.message || e) }));
    return true;
  });
})();
