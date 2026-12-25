// Runs inside Google Business Profile Manager's reviews page (business.google.com/reviews).
// Injected by the side panel on demand. It reads review cards and fills reply boxes.
// It never clicks "Post reply".
(() => {
  if (window.__reviewDrafterGoogleLoaded) return;
  window.__reviewDrafterGoogleLoaded = true;

  const MAX_PAGES = 40;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeout = 10000, step = 150) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const value = fn();
      if (value) return value;
      await sleep(step);
    }
    return null;
  }
  const progress = (message) => chrome.runtime.sendMessage({ type: "progress", message }).catch(() => {});
  const buttons = (root) => [...root.querySelectorAll("button")];
  // Google can show the page in English or Vietnamese (hl=vi, or a Vietnamese Google account), so
  // each word the extension looks for is listed in both.
  const nfc = (s) => (s || "").normalize("NFC").trim();
  const replyButton = (card) =>
    buttons(card).find((b) => /(Reply|Trả lời)$/.test(nfc(b.textContent)) && !/Post reply|Đăng trả lời/i.test(nfc(b.textContent)));
  const isAnswered = (card) => buttons(card).some((b) => ["Edit", "Chỉnh sửa"].includes(nfc(b.textContent)));

  // A card is the largest ancestor of a [data-review-id] that holds only that one review.
  function cardOf(marker) {
    let card = marker;
    while (card.parentElement && card.parentElement.querySelectorAll("[data-review-id]").length === 1) card = card.parentElement;
    return card;
  }
  const cards = () => [...document.querySelectorAll("[data-review-id]")].map((m) => ({ id: m.getAttribute("data-review-id"), card: cardOf(m) }));
  const firstId = () => cards()[0]?.id || "";

  // "20 hours ago", "a week ago", "3 months ago" → days. Vietnamese: "3 giờ trước", "1 tuần trước", "Hôm qua".
  const VI_UNITS = { giây: 0, phút: 0, giờ: 0, ngày: 1, tuần: 7, tháng: 30, năm: 365 };
  function ageDays(text) {
    const t = nfc(text.replace(/[\uE000-\uF8FF]/g, "")).toLowerCase(); // the line starts with the star icons
    if (/^(hôm nay|vừa xong)$/.test(t)) return 0;
    if (t === "hôm qua") return 1;
    const vi = t.match(/^(\d+|một)\s+(giây|phút|giờ|ngày|tuần|tháng|năm)\s+trước$/);
    if (vi) return (vi[1] === "một" ? 1 : Number(vi[1])) * VI_UNITS[vi[2]];
    const m = text.toLowerCase().match(/\b(a|an|\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago\b/);
    if (!m) return null;
    const n = m[1] === "a" || m[1] === "an" ? 1 : Number(m[1]);
    return n * { second: 0, minute: 0, hour: 0, day: 1, week: 7, month: 30, year: 365 }[m[2]];
  }

  function stars(card) {
    // Filled and empty stars differ only by a class; the first star is always filled.
    // Each star is an icon <span aria-hidden="true"> holding one icon-font character.
    const isStar = (c) => c.tagName === "SPAN" && c.getAttribute("aria-hidden") === "true" && c.textContent.trim().length <= 2;
    const row = [...card.querySelectorAll("span")].find((s) => s.children.length === 5 && [...s.children].every(isStar));
    if (!row) return "";
    const filled = row.children[0].className;
    return String([...row.children].filter((c) => c.className === filled).length);
  }

  function readCard({ id, card }) {
    const lines = card.innerText.split("\n").map((l) => l.trim()).filter(Boolean);
    const dateText = lines.find((l) => ageDays(l) !== null) || "";
    const full = (card.querySelector("[jsname=QUIPvd]")?.textContent || card.querySelector("[jsname=an9Zef]")?.textContent || "")
      .replace(/\s*(More|Thêm)$/, "")
      .trim();
    const noText = !full || /didn't write a review|không viết bài đánh giá/i.test(card.innerText.normalize("NFC"));
    let text = full;
    let original = "";
    const translated = full
      .normalize("NFC")
      .match(/^\((?:Translated by Google|Bản dịch tự động của Google)\)\s*([\s\S]*?)\s*\((?:Original|Bản gốc)\)\s*([\s\S]*)$/);
    if (translated) {
      text = translated[1].trim();
      original = translated[2].trim();
    }
    return {
      id,
      business: lines[0] || "",
      guest: (card.querySelector("a[href*='contrib'], a[href*='maps/contrib']")?.textContent || lines.find((l, i) => i > 1 && l !== dateText && !/^\d/.test(l)) || "").trim(),
      score: stars(card),
      scale: 5,
      date: dateText,
      age: ageDays(dateText),
      liked: original ? `${original}` : text,
      translation: original ? text : "",
      noText,
      canReply: !!replyButton(card) || !!card.querySelector("textarea"),
      answered: isAnswered(card),
    };
  }

  async function openReply(card) {
    const open = card.querySelector("textarea");
    if (open && open.offsetParent) return open;
    const reply = replyButton(card);
    if (!reply) return null;
    reply.click();
    return waitFor(() => {
      const box = card.querySelector("textarea");
      return box && box.offsetParent ? box : null;
    }, 5000);
  }

  function setBox(box, value) {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(box, value);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.dispatchEvent(new Event("change", { bubbles: true }));
  }

  const PAGER = { Previous: ["Previous", "Trước"], Next: ["Next", "Tiếp theo"] };
  const pagerButton = (label) => buttons(document).find((b) => (PAGER[label] || [label]).includes(nfc(b.getAttribute("aria-label"))));
  async function turnPage(label) {
    const button = pagerButton(label);
    if (!button || button.disabled) return false;
    const before = firstId();
    button.click();
    await waitFor(() => firstId() && firstId() !== before, 15000);
    await sleep(300);
    return true;
  }
  async function goToFirstPage() {
    for (let i = 0; i < MAX_PAGES && (await turnPage("Previous")); i++);
  }

  async function scan({ since, business }) {
    const maxAge = (Date.now() - since) / 86400000;
    const wanted = (business || "").toLowerCase();
    await goToFirstPage();
    const found = [];
    let skippedNoText = 0;
    for (let page = 1; page <= MAX_PAGES; page++) {
      progress(`Reading page ${page}…`);
      const onPage = cards();
      if (!onPage.length) break;
      let older = false;
      for (const item of onPage) {
        const review = readCard(item);
        if (review.age !== null && review.age > maxAge) {
          older = true;
          continue;
        }
        if (wanted && !review.business.toLowerCase().includes(wanted)) continue;
        if (!review.canReply || review.answered) continue;
        if (review.noText) {
          skippedNoText++;
          continue;
        }
        review.page = page;
        found.push(review);
      }
      if (older || !(await turnPage("Next"))) break;
    }
    await goToFirstPage();
    return { reviews: found, skippedNoText };
  }

  async function fill({ drafts }) {
    let filled = 0;
    const answered = [];
    for (const { id, card } of cards()) {
      if (!(id in drafts)) continue;
      if (isAnswered(card)) {
        answered.push(id);
        continue;
      }
      const box = await openReply(card);
      if (!box) continue;
      setBox(box, drafts[id]);
      filled++;
    }
    cards()
      .find(({ id, card }) => id in drafts && card.querySelector("textarea")?.offsetParent)
      ?.card.scrollIntoView({ behavior: "smooth", block: "center" });
    return { filled, answered, onPage: cards().map((c) => c.id) };
  }

  // Moves forward to the next page holding a draft and fills it there. Past the look-back
  // period or the last page it starts again from page 1, and stops back where it started.
  async function nextWithDrafts({ drafts, since }) {
    // Leaving the page would wipe replies filled but not posted yet.
    if (cards().some(({ card }) => card.querySelector("textarea")?.offsetParent && card.querySelector("textarea").value.trim()))
      return { unsent: true, filled: 0, answered: [], onPage: cards().map((c) => c.id) };
    const maxAge = (Date.now() - since) / 86400000;
    const start = firstId();
    const answered = [];
    let wrapped = false;
    for (let i = 0; i < MAX_PAGES * 2; i++) {
      const tooOld = cards().some((c) => (readCard(c).age ?? 0) > maxAge);
      if (!tooOld && (await turnPage("Next"))) {
        // moved forward
      } else if (!wrapped) {
        wrapped = true;
        await goToFirstPage();
      } else break;
      if (wrapped && firstId() === start) break;
      if (!cards().some((c) => c.id in drafts)) continue;
      const result = await fill({ drafts });
      answered.push(...result.answered);
      if (result.filled) return { ...result, answered, where: currentPage() };
    }
    return { filled: 0, answered, onPage: cards().map((c) => c.id), where: currentPage() };
  }
  // Google shows "51–60 of many" instead of page numbers.
  const currentPage = () => {
    const range = document.body.innerText.match(/(\d+)\s*[–-]\s*(\d+) (?:of|trong số)/);
    if (!range) return "this page";
    const [start, end] = [Number(range[1]), Number(range[2])];
    const size = Math.max(10, end - start + 1);
    return `page ${Math.floor((start - 1) / size) + 1} (${range[1]}–${range[2]})`;
  };

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg.site !== "google") return false;
    const job =
      msg.type === "scan" ? scan(msg) : msg.type === "fill" ? fill(msg) : msg.type === "nextDrafts" ? nextWithDrafts(msg) : null;
    if (!job) return false;
    job.then((result) => reply({ ok: true, ...result })).catch((e) => reply({ ok: false, error: String(e?.message || e) }));
    return true;
  });
})();
