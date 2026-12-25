// Runs inside the Agoda Partner Portal's guest messages page (…/app/hermes/inbox/…).
// Injected by the side panel on demand. Reads the open conversation and its booking details,
// and fills the reply box. It never clicks "Send".
(() => {
  if (window.__reviewDrafterAgodaInboxLoaded) return;
  window.__reviewDrafterAgodaInboxLoaded = true;

  const MAX_MESSAGES = 15;
  const MAX_HOTEL_CHARS = 1200;
  const MAX_GUEST_CHARS = 3000;
  const MAX_NOTICE_CHARS = 300; // Agoda's own notices ("IMPORTANT: This feature allows…")
  // Booking details passed on to DeepSeek; the booking and property IDs and the booking date are left out.
  const DETAILS = ["Guest name", "Guest's country of residence", "Booking status", "Check-in date", "Check-out date", "Room type & benefits", "Length of stay", "Adults", "Children"];

  // On the Vietnamese portal (/vi-vn/) the labels are in Vietnamese: read them under their English names.
  const VIETNAMESE = {
    "Tên người đặt": "Booker name",
    "Tên khách": "Guest name",
    "Quốc gia cư trú của khách": "Guest's country of residence",
    "Mã đơn đặt phòng": "Booking ID",
    "Trạng thái đơn đặt phòng": "Booking status",
    "Ngày nhận phòng": "Check-in date",
    "Ngày trả phòng": "Check-out date",
    "Ngày đặt phòng": "Booking date",
    "Mã số khách sạn": "Property ID",
    "Tên cơ sở lưu trú": "Property name",
    "Loại phòng và quyền lợi": "Room type & benefits",
    "Thời gian lưu trú": "Length of stay",
    "Người lớn": "Adults",
    "Trẻ em": "Children",
  };
  const englishLabel = (label) => VIETNAMESE[label.normalize("NFC")] || label;

  const textBox = () => document.querySelector("textarea[data-testid=inbox-conversation-send-message-text-area]");
  const cut = (text, max) => (text.length > max ? `${text.slice(0, max)} […]` : text);

  // The booking details tab: data-testid="booking-details-<label>", then "booking-details-<value>".
  function bookingDetails() {
    const cells = [...document.querySelectorAll('[data-testid^="booking-details-"]')].filter((e) => e.dataset.testid !== "booking-details-section");
    const details = {};
    for (let i = 0; i + 1 < cells.length; i += 2) {
      const label = englishLabel(cells[i].innerText.trim());
      if (label) details[label] = cells[i + 1].innerText.trim();
    }
    return details;
  }

  // Messages in page order. Agoda marks no sender: the hotel's bubbles sit on the right, the
  // guest's on the left. Agoda's own notices and special requests are in <article> cards.
  function conversation() {
    const box = document.querySelector("[data-testid=inbox-message-cards-container]");
    if (!box) return [];
    const edges = box.getBoundingClientRect();
    const out = [];
    let day = "";
    for (const row of box.children) {
      const bubbles = row.matches("[data-element-name=iris-chat-message]") ? [row] : [...row.querySelectorAll("[data-element-name=iris-chat-message]")];
      if (!bubbles.length) {
        const t = row.innerText.trim(); // a date line: "16 Sep 2025", "Today"
        if (t && t.length < 30 && !t.includes("\n")) day = t;
        continue;
      }
      for (const bubble of bubbles) {
        const text = bubble.innerText.trim();
        if (!text) continue;
        const r = bubble.getBoundingClientRect();
        const from = bubble.closest("article") ? "notice" : r.left - edges.left > edges.right - r.right ? "hotel" : "guest";
        const time = row.innerText.replace(bubble.innerText, "").match(/\b\d{1,2}:\d{2}\b/)?.[0] || "";
        out.push({
          from,
          automatic: false,
          when: [day, time].filter(Boolean).join(" "),
          text: cut(text, from === "guest" ? MAX_GUEST_CHARS : from === "hotel" ? MAX_HOTEL_CHARS : MAX_NOTICE_CHARS),
        });
      }
    }
    return out.slice(-MAX_MESSAGES);
  }

  const bookingId = () => textBox()?.dataset.bookingId || bookingDetails()["Booking ID"] || "";

  function read() {
    if (!textBox()) throw new Error("Open a conversation first: click a guest on the left.");
    const details = bookingDetails();
    const messages = conversation();
    if (!messages.some((m) => m.from === "guest")) throw new Error("The guest hasn't written anything in this conversation yet.");
    return {
      platform: "Agoda",
      ref: bookingId(),
      guest: details["Guest name"] || details["Booker name"] || "",
      info: DETAILS.filter((k) => details[k]).map((k) => [k, details[k]]),
      messages,
      lastFrom: messages.filter((m) => m.from !== "notice").at(-1)?.from || "guest",
    };
  }

  // Fills the reply box, if it is still the same conversation and the box is empty (or still holds
  // the previous draft, unchanged).
  function fill({ text, ref, replace }) {
    const box = textBox();
    if (!box) throw new Error("Open the conversation first.");
    const now = bookingId();
    if (ref && now && ref !== now) return { otherConversation: true };
    if (box.value.trim() && box.value !== replace) return { notEmpty: true };
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(box, text);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.dispatchEvent(new Event("change", { bubbles: true }));
    box.scrollIntoView({ block: "center" });
    box.focus();
    return { filled: true };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg.site !== "agoda-inbox") return false;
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
