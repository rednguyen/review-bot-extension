// Runs inside the Booking.com extranet's guest messages page (…/manage/messaging/inbox.html).
// Injected by the side panel on demand. Reads the open conversation and its booking details,
// and fills the reply box. It never clicks "Send".
(() => {
  if (window.__reviewDrafterInboxLoaded) return;
  window.__reviewDrafterInboxLoaded = true;

  const MAX_MESSAGES = 15; // the latest ones; older ones are rarely needed for the answer
  const MAX_HOTEL_CHARS = 1200; // the hotel's long automatic letters are cut short
  const MAX_GUEST_CHARS = 3000;
  const LABELS = [
    "Guest name:",
    "Booking reference number:",
    "Arrival:",
    "Departure:",
    "Total price:",
    "Preferred language:",
    "Total guests:",
  ];
  const isLabel = (line) => LABELS.includes(line) || /^\d+ rooms?:$/.test(line);
  // On the Vietnamese extranet (lang=vi) the labels are in Vietnamese: read them under their English names.
  const VIETNAMESE = {
    "Tên khách:": "Guest name:",
    "Số đặt phòng tham chiếu:": "Booking reference number:",
    "Ngày đến:": "Arrival:",
    "Ngày đi:": "Departure:",
    "Tổng giá:": "Total price:",
    "Ngôn ngữ ưu tiên:": "Preferred language:",
    "Tổng số khách:": "Total guests:",
  };
  const english = (line) => {
    const l = line.normalize("NFC");
    const rooms = l.match(/^(\d+) phòng:$/);
    return VIETNAMESE[l] || (rooms ? `${rooms[1]} room${rooms[1] === "1" ? "" : "s"}:` : line);
  };

  const textBox = () => document.querySelector("textarea[data-test-id=chat-form-textarea]");
  const lines = (el) => el.innerText.split("\n").map((l) => l.trim()).filter(Boolean);
  const cut = (text, max) => (text.length > max ? `${text.slice(0, max)} […]` : text);

  // The booking box beside the conversation: "Guest name:", "Arrival:" … each followed by its value.
  function bookingDetails() {
    const box = [...document.querySelectorAll("aside, section, div")]
      .filter(
        (e) =>
          /Guest name:|Tên khách:/.test(e.innerText.normalize("NFC")) &&
          /Booking reference number:|Số đặt phòng tham chiếu:/.test(e.innerText.normalize("NFC")) &&
          e.innerText.length < 3000,
      )
      .pop(); // the innermost one
    const details = {};
    if (!box) return details;
    const all = lines(box).map(english);
    for (let i = 0; i < all.length; i++) {
      if (!isLabel(all[i])) continue;
      const value = [];
      for (let j = i + 1; j < all.length && !isLabel(all[j]) && !/^(View full|Xem đầy đủ)/i.test(all[j].normalize("NFC")); j++) value.push(all[j]);
      details[all[i].replace(/:$/, "")] = value.join(" ");
    }
    return details;
  }

  // Messages in page order, with the date badges ("Today", "Dec 20, 2026") between them.
  function conversation() {
    const out = [];
    let day = "";
    for (const el of document.querySelectorAll("[data-test-id=message-date-group-badge], [data-test-id=message-item-container]")) {
      if (el.dataset.testId === "message-date-group-badge") {
        day = el.innerText.trim();
        day = { "Hôm nay": "Today", "Hôm qua": "Yesterday" }[day.normalize("NFC")] || day;
        continue;
      }
      const fromHotel = el.classList.contains("message__container--partner");
      const meta = el.querySelector("[data-test-id=message-item-time]")?.innerText || "";
      const time = meta.match(/\b\d{1,2}:\d{2}\b(?![\s\S]*\d{1,2}:\d{2})/)?.[0] || "";
      const content = el.querySelector("[data-test-id=message-item-content]")?.innerText.trim() || "";
      const images = el.querySelectorAll("[data-test-id=image-attachment-tile]").length;
      const text = content || (images ? `[sent ${images > 1 ? "pictures" : "a picture"}]` : "");
      if (!text) continue;
      out.push({
        from: fromHotel ? "hotel" : "guest",
        automatic: /sent automatically|được gửi tự động/i.test(meta.normalize("NFC")),
        when: [day, time].filter(Boolean).join(" "),
        text: cut(text, fromHotel ? MAX_HOTEL_CHARS : MAX_GUEST_CHARS),
      });
    }
    return out.slice(-MAX_MESSAGES);
  }

  function read() {
    if (!textBox()) throw new Error("Open a conversation first: click a guest on the left.");
    const details = bookingDetails();
    const messages = conversation();
    if (!messages.length) throw new Error("This conversation has no messages to answer yet.");
    return {
      platform: "Booking.com",
      ref: details["Booking reference number"] || "",
      guest: details["Guest name"] || "",
      details,
      messages,
      lastFrom: messages.at(-1).from,
    };
  }

  // Fills the reply box, if it is still the same conversation and the box is empty (or still holds
  // the previous draft, unchanged, when redrafting).
  function fill({ text, ref, replace }) {
    const box = textBox();
    if (!box) throw new Error("Open the conversation first.");
    const now = bookingDetails()["Booking reference number"] || "";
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
    if (msg.site !== "booking-inbox") return false;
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
