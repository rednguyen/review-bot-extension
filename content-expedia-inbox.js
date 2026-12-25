// Runs inside Expedia Partner Central's Messages (apps.expediapartnercentral.com/lodging/conversations/messageCenter.html).
// Injected by the side panel on demand. Reads the open conversation and its reservation details,
// and fills the message box. It never clicks "Send".
(() => {
  if (window.__reviewDrafterExpediaInboxLoaded) return;
  window.__reviewDrafterExpediaInboxLoaded = true;

  const MAX_MESSAGES = 15;
  const MAX_HOTEL_CHARS = 1200;
  const MAX_GUEST_CHARS = 3000;

  const textBox = () => document.querySelector('textarea[name="Message composer"]');
  const cut = (text, max) => (text.length > max ? `${text.slice(0, max)} […]` : text);
  const hasWords = (text) => /[\p{L}\p{N}]/u.test(text);
  // Partner Central can be in English or Vietnamese. In Vietnamese, dates are written day first (24/12/2026).
  const vietnamese = () => /^vi\b/i.test(document.documentElement.lang || "");

  // Reservation number: "#2541193281" in the Reservation details panel.
  const reservation = () => document.querySelector(".booking-details .click-to-copy .display")?.textContent.replace(/[^\d]/g, "") || "";

  // The Reservation details panel: one cell per fact. The price cell and the reservation number
  // are left out.
  function reservationInfo() {
    const info = [];
    for (const cell of document.querySelectorAll(".booking-details > *")) {
      const parts = cell.innerText.split("\n").map((l) => l.trim()).filter(Boolean);
      const t = parts.join(", ").normalize("NFC");
      if (!t || /^(Reservation details|Chi tiết đặt phòng)/.test(t)) continue;
      if (cell.querySelector(".click-to-copy")) info.push(["Booked through", parts[0]]);
      else if (/\d{1,2}\/\d{1,2}\/\d{4}/.test(t)) info.push([vietnamese() ? "Stay (day/month/year)" : "Stay (month/day/year)", t]);
      else if (/\badults?\b|\bchild|người lớn|trẻ em/i.test(t)) info.push(["Guests", t]);
      else if (/\b[A-Z]{3} [\d.,]+[.,]\d{2}\b|\bcollect\b/i.test(t)) continue; // price
      else info.push(["Room", t]);
    }
    return info;
  }

  // Messages in page order. The guest's are marked "received", the hotel's "sent", and the hotel's
  // scheduled templates "template-sent". A special request from the booking shows as a received
  // message too.
  function conversation() {
    const out = [];
    for (const item of document.querySelectorAll(".messages-list .message-container")) {
      const bubble = item.querySelector(".message, .template-sent");
      if (!bubble) continue;
      const guest = bubble.classList.contains("received");
      const template = bubble.classList.contains("template-sent");
      const request = bubble.querySelector(".special-request-body");
      // Attachments show as a file name ("email-attachment.html HTML"): say only that there was one.
      const attachments = [...bubble.querySelectorAll(".attachment-container")];
      let text = (request || bubble).innerText;
      for (const a of attachments) text = text.replace(a.innerText, "");
      text = text.trim();
      const attached = attachments.length;
      if (template) text = text.normalize("NFC").replace(/^(Scheduled template|Tin nhắn gửi theo lịch)\s*/i, "");
      if (attached) text = [text, "(attachment)"].filter(Boolean).join("\n");
      if (!hasWords(text)) continue; // e.g. a special request of just "."
      if (request) text = `(Special request from the booking) ${text}`;
      out.push({
        from: guest ? "guest" : "hotel",
        automatic: template,
        when: item.querySelector(".message-metadata .timestamp")?.innerText.trim() || "",
        text: cut(text, guest ? MAX_GUEST_CHARS : MAX_HOTEL_CHARS),
      });
    }
    return out.slice(-MAX_MESSAGES);
  }

  // Expedia disables the box when it can't be answered, and says why in the box: "This reservation
  // was made on a site that does not support messaging" (partner sites), or for a cancelled booking.
  function cannotReply(box) {
    const why = box.placeholder && !/^(Type your message|Nhập tin nhắn)/i.test(box.placeholder.normalize("NFC")) ? ` It says: “${box.placeholder.trim()}”` : "";
    return `Expedia doesn't allow replies in this conversation.${why}`;
  }

  function read() {
    const box = textBox();
    if (!box || !document.querySelector(".messages-list")) throw new Error("Open a conversation first: click a guest in the list.");
    if (box.disabled) throw new Error(cannotReply(box));
    const messages = conversation();
    if (!messages.some((m) => m.from === "guest")) throw new Error("The guest hasn't written anything in this conversation yet.");
    const guest = document.querySelector("h1")?.innerText.trim() || "";
    return {
      platform: "Expedia",
      ref: reservation(),
      guest,
      info: [["Guest name", guest], ...reservationInfo(), vietnamese() ? ["Message dates", "day/month"] : []].filter(([, v]) => v),
      messages,
      lastFrom: messages.at(-1).from,
    };
  }

  // Fills the message box, if it is still the same conversation and the box is empty (or still
  // holds the previous draft, unchanged).
  function fill({ text, ref, replace }) {
    const box = textBox();
    if (!box) throw new Error("Open the conversation first.");
    if (box.disabled) throw new Error(cannotReply(box));
    const now = reservation();
    if (ref && now && ref !== now) return { otherConversation: true };
    if (box.value.trim() && box.value !== replace) return { notEmpty: true };
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(box, text);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.dispatchEvent(new Event("change", { bubbles: true }));
    box.scrollIntoView({ block: "center" });
    box.focus();
    // Expedia enables its Send button on its next refresh, or as soon as someone clicks in the box.
    return { filled: true, note: "If Send is still greyed out, click once in the message box." };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg.site !== "expedia-inbox") return false;
    try {
      const result = msg.type === "read" ? read() : msg.type === "fill" ? fill(msg) : null;
      if (!result) return false;
      reply({ ok: true, ...result });
    } catch (e) {
      reply({ ok: false, error: String(e?.message || e) });
    }
    return false;
  });
})();
