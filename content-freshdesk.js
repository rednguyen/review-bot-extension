// Runs inside a Freshdesk ticket (https://<company>.freshdesk.com/a/tickets/<number>). Injected by
// the side panel on demand. Reads the ticket's emails and fills the reply editor. It never clicks
// Send: staff check every reply first.
(() => {
  if (window.__lalunaFreshdeskLoaded) return;
  window.__lalunaFreshdeskLoaded = true;

  const MAX_MESSAGES = 20;
  const MAX_HOTEL_CHARS = 1500;
  const MAX_GUEST_CHARS = 3000;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const cut = (text, max) => (text.length > max ? `${text.slice(0, max)} […]` : text);
  const same = (a, b) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();

  // "#12345" from /a/tickets/12345, or "" on another Freshdesk page.
  const ticketRef = () => {
    const n = location.pathname.match(/\/a\/tickets\/(\d+)/)?.[1];
    return n ? `#${n}` : "";
  };
  const editor = () => document.querySelector('.fr-element[contenteditable="true"]');

  // Mail apps' own lines, left out of the text the bot reads.
  const JUNK = /^(get outlook for (ios|android)|sent from my (iphone|ipad|android|samsung.*|galaxy.*)|sent from yahoo mail.*|gửi từ (iphone|ipad) của tôi)$/i;
  function textOf(el) {
    // innerText leaves out the quoted earlier emails, which Freshdesk hides.
    return (el?.innerText || "")
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l) => !JUNK.test(l.trim()))
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  // Older emails are folded under "+20 conversations": open them (it only loads them).
  async function loadAll() {
    for (let i = 0; i < 3; i++) {
      const more = document.querySelector('[data-test-button="load-more"]');
      if (!more) return;
      more.click();
      for (let t = 0; t < 20 && document.querySelector('[data-test-button="load-more"]') === more; t++) await wait(250);
    }
  }

  // The ticket's emails, oldest first. The sender's link says who wrote it: /a/agents/… (the
  // hotel) or /a/contacts/… (the guest). Private notes and forwards are left out.
  function conversation() {
    const out = [];
    for (const item of document.querySelectorAll(".ticket-details__item")) {
      const sender = item.querySelector('[data-test-id="user-name"]');
      if (!sender) continue;
      const action = (item.querySelector('[data-test-id="conversation-status"]')?.innerText || "").trim();
      if (/note|ghi chú|forward|chuyển tiếp/i.test(action) || /private/i.test(String(item.className))) continue;
      const hotel = sender.hasAttribute("data-test-is-agent") || /\/a\/agents\//.test(sender.getAttribute("href") || "");
      const body = item.classList.contains("ticket-description")
        ? item.querySelector(".desc-text .text__content, .ticket-details__item__content .text__content")
        : item.querySelector(".ticket-details__conversation__content");
      const text = textOf(body) || "(an email with only attachments or pictures)";
      out.push({
        from: hotel ? "hotel" : "guest",
        automatic: false,
        when: item.querySelector('[data-test-id="time-info"]')?.getAttribute("aria-label") || "",
        text: cut(text, hotel ? MAX_HOTEL_CHARS : MAX_GUEST_CHARS),
        sender: sender.innerText.trim(),
      });
    }
    return out.slice(-MAX_MESSAGES);
  }

  // The guest's name, from the sender of their emails. Freshdesk often shows only the email
  // address's first part ("annak88", "johnsmith"): a name counts only with two to four words and
  // no digits. Otherwise the bot looks for the name in the emails (a signature, the hotel's "Dear …").
  const guestName = (sender) => (sender && !/[\d@]/.test(sender) && /^\S+(\s+\S+){1,3}$/.test(sender) ? sender : "");

  async function read() {
    const ref = ticketRef();
    if (!ref) throw new Error("Open a ticket first: click a ticket in the list.");
    await loadAll();
    const all = conversation();
    if (!all.some((m) => m.from === "guest")) throw new Error("The guest hasn't written in this ticket yet.");
    const fromList = [...all].reverse().find((m) => m.from === "guest")?.sender || "";
    const messages = all.map(({ sender, ...m }) => m);
    const subject = document.querySelector(".ticket-subject-heading")?.innerText.trim() || "";
    return {
      platform: "Freshdesk",
      ref,
      guest: guestName(fromList),
      info: [
        ["Channel", "Email (Freshdesk ticket; no booking details: use what is written in the emails)"],
        ...(subject ? [["Email subject", subject]] : []),
      ],
      messages,
      lastFrom: messages.at(-1).from,
      signoffOnPage: true,
    };
  }

  const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  // Opens the reply editor if needed and puts the draft in place of Freshdesk's greeting line
  // ("Hi <name>,"), keeping the template's closing lines and the agent's signature below it.
  // If staff already wrote something there (not the previous draft), nothing is changed.
  async function fill({ text, ref, replace }) {
    if (ref && ticketRef() !== ref) return { otherConversation: true };
    let box = editor();
    // Only Freshdesk's Reply box goes to the guest. A Note or Forward box looks the same inside:
    // tell staff to close it rather than put the reply there.
    if (box && !box.closest('.ticket__editor-reply, [data-test-id="reply-action"]'))
      throw new Error("A Note or Forward box is open: close it (Cancel), then press “Fill reply box” again.");
    if (!box) {
      const reply = document.querySelector('[data-test-id="ticket-action-reply-top"], [data-test-id="ticket-action-reply"]');
      if (!reply) throw new Error("Freshdesk's Reply button was not found. Reload the page and try again.");
      reply.click();
      for (let t = 0; t < 30 && !(box = editor()); t++) await wait(200);
      if (!box) throw new Error("The reply box did not open. Click Reply, then press “Fill reply box” again.");
      await wait(600); // the template and signature load just after the box opens
    }
    const first = box.firstElementChild;
    const current = (first?.innerText || "").trim();
    // Freshdesk's template starts with one short greeting line ("Hi Anna,"), or nothing.
    const isGreeting = !current || (!current.includes("\n") && current.length <= 60 && /,\s*$/.test(current));
    if (!isGreeting && !(replace && same(current, replace))) return { notEmpty: true };

    box.focus();
    const range = document.createRange();
    if (first) range.selectNodeContents(first);
    else range.setStart(box, 0);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    await wait(50);
    // Froala (Freshdesk's editor) ignores a script's paste, but takes the browser's own insert.
    const html = escape(text).replace(/\n/g, "<br>") + "<br><br>";
    document.execCommand("insertHTML", false, html);
    await wait(300);
    const start = text.split("\n")[0].trim().slice(0, 20);
    if (!editor()?.innerText.includes(start)) throw new Error("Freshdesk did not take the text. Click Reply, then press “Fill reply box” again.");
    return { filled: true };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg.site !== "freshdesk-inbox") return false;
    (async () => (msg.type === "read" ? read() : msg.type === "fill" ? fill(msg) : null))()
      .then((result) => reply(result ? { ok: true, ...result } : { ok: false, error: "Unknown request." }))
      .catch((e) => reply({ ok: false, error: String(e?.message || e) }));
    return true;
  });
})();
