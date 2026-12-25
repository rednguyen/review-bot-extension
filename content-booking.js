// Runs inside the Booking.com extranet reviews page. Injected by the side panel on demand.
// It reads review cards and fills reply boxes. It never clicks "Send".
(() => {
  if (window.__reviewDrafterLoaded) return;
  window.__reviewDrafterLoaded = true;

  const CARD = ".gr-review-card";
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
  const text = (el) => (el ? el.innerText.replace(/\s+\n/g, "\n").trim() : "");
  // The extranet can be in English or Vietnamese. Vietnamese accents can come in two Unicode forms
  // ("Huỷ" written as one character or as "u" + a mark), so labels are compared normalised.
  const LABELS = {
    Reply: ["Reply", "Trả lời"],
    Cancel: ["Cancel", "Huỷ bỏ", "Hủy bỏ", "Huỷ", "Hủy"],
  };
  const norm = (s) => s.normalize("NFC").trim().toLowerCase();
  const buttonByText = (root, label) => {
    const want = (LABELS[label] || [label]).map(norm);
    return [...root.querySelectorAll("button")].find((b) => want.includes(norm(b.textContent)));
  };
  // "Dec 24, 2026" (English) or "24 tháng 12 2026" (Vietnamese).
  function parseDate(s) {
    const vi = s.normalize("NFC").match(/(\d{1,2})\s+tháng\s+(\d{1,2}),?\s+(\d{4})/);
    if (vi) return new Date(Number(vi[3]), Number(vi[2]) - 1, Number(vi[1])).getTime();
    return Date.parse(s) || 0;
  }
  const progress = (message) => chrome.runtime.sendMessage({ type: "progress", message }).catch(() => {});

  const cards = () => [...document.querySelectorAll(CARD)];
  const cardId = (card) => card.querySelector(".gr-review-card__reservation-link")?.textContent.trim() || "";
  const firstId = () => (cards()[0] ? cardId(cards()[0]) : "");
  // "1 - 10 of 2,976 items" (English) or "1-10/2976 hạng mục" (Vietnamese).
  const pagerText = () => (document.body.innerText.normalize("NFC").match(/\d+\s*-\s*\d+(?: of [\d,.]+ items|\s*\/\s*[\d,.]+ hạng mục)/) || [""])[0];

  function readCard(card) {
    const nameCountry = text(card.querySelector("[data-test-id=review-guest-name]"));
    const comma = nameCountry.lastIndexOf(",");
    const scores = [...card.querySelectorAll("[data-test-id=score-title]")].map((t) => {
      const score = t.parentElement?.querySelector("[data-test-id=score-display]");
      return `${text(t)} ${text(score)}`;
    });
    const dateText = text(card.querySelector(".gr-review-score__date"));
    return {
      id: cardId(card),
      guest: comma > 0 ? nameCountry.slice(0, comma).trim() : nameCountry,
      country: comma > 0 ? nameCountry.slice(comma + 1).trim().toUpperCase() : "",
      score: text(card.querySelector(".bui-review-score__badge")),
      date: dateText,
      time: parseDate(dateText),
      title: text(card.querySelector("[data-test-id=review-title]")),
      liked: text(card.querySelector("[data-test-id=positive-text] .gr-review-card__comment-text")),
      disliked: text(card.querySelector("[data-test-id=negative-text] .gr-review-card__comment-text")),
      scores,
      canReply: !!buttonByText(card, "Reply") || !!card.querySelector("textarea"),
    };
  }

  async function openReply(card) {
    const open = card.querySelector("textarea");
    if (open) return open;
    const reply = buttonByText(card, "Reply");
    if (!reply) return null;
    reply.click();
    return waitFor(() => card.querySelector("textarea"), 5000);
  }

  // The reply box's placeholder names the language Booking.com wants: "Reply in the guest's language (Italian)",
  // or in Vietnamese "Vui lòng trả lời bằng ngôn ngữ của khách này (Tiếng Anh)".
  async function replyLanguage(card) {
    const wasOpen = !!card.querySelector("textarea");
    const box = await openReply(card);
    if (!box) return "";
    const lang = (box.getAttribute("placeholder") || "").match(/\(([^)]+)\)\s*$/)?.[1] || "";
    if (!wasOpen && !box.value) buttonByText(card, "Cancel")?.click();
    return lang;
  }

  function setBox(box, value) {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(box, value);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.dispatchEvent(new Event("change", { bubbles: true }));
  }

  async function afterListChange(before) {
    await waitFor(() => (firstId() && firstId() !== before.first) || pagerText() !== before.pager, 15000);
    await sleep(400);
  }

  // Unanswered list, newest first. The page size stays at Booking.com's 10: at 30 a page,
  // page 2 of the "Without replies" list comes back empty (a Booking.com bug).
  async function prepareList() {
    const before = { first: firstId(), pager: pagerText() };
    let changed = false;
    const filter = document.querySelector('input[type=radio][value="without_replies"]');
    if (filter && !filter.checked) {
      (document.querySelector(`label[for="${filter.id}"]`) || filter).click();
      await afterListChange(before);
      changed = true;
    }
    for (const select of document.querySelectorAll("select")) {
      const options = [...select.options];
      const want =
        options.find((o) => /newest first|mới nhất/i.test(o.text.normalize("NFC"))) ||
        options.find((o) => /^10 (items|hạng mục)$/i.test(o.text.normalize("NFC").trim()));
      if (want && select.value !== want.value) {
        const b = { first: firstId(), pager: pagerText() };
        select.value = want.value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
        await afterListChange(b);
        changed = true;
      }
    }
    return changed;
  }

  function nextPageButton() {
    const all = [...document.querySelectorAll("button, a, [role=button]")].filter((e) => !e.closest(CARD));
    // Booking.com marks a disabled arrow on its parent: "bui-pagination__item--disabled".
    const usable = (e) =>
      !e.disabled &&
      e.getAttribute("aria-disabled") !== "true" &&
      !/disabled/.test(`${e.className} ${e.parentElement?.className || ""}`);
    const byLabel = all.find((e) => /next|trang sau/i.test((e.getAttribute("aria-label") || e.title || "").normalize("NFC")) && usable(e));
    if (byLabel) return byLabel;
    const numbers = all.filter((e) => /^\d+$/.test(e.textContent.trim()));
    const current = numbers.find(
      (e) =>
        e.getAttribute("aria-current") ||
        /active|selected|current/i.test(`${e.className} ${e.parentElement?.className || ""}`),
    );
    if (!current) return null;
    const n = Number(current.textContent.trim());
    return numbers.find((e) => Number(e.textContent.trim()) === n + 1) || null;
  }

  async function goToFirstPage() {
    const all = [...document.querySelectorAll("button, a, [role=button]")].filter((e) => !e.closest(CARD));
    const one = all.find((e) => e.textContent.trim() === "1");
    if (!one) return;
    const isCurrent =
      one.getAttribute("aria-current") || /active|selected|current/i.test(`${one.className} ${one.parentElement?.className || ""}`);
    if (isCurrent) return;
    const before = { first: firstId(), pager: pagerText() };
    one.click();
    await afterListChange(before);
  }

  async function scan({ since }) {
    progress("Setting the list to unanswered, newest first…");
    await prepareList();
    await goToFirstPage();
    const found = [];
    let skippedNoText = 0;
    for (let page = 1; page <= MAX_PAGES; page++) {
      progress(`Reading page ${page} (${pagerText() || "…"})`);
      if (!cards().length) break;
      let older = false;
      for (const card of cards()) {
        const review = readCard(card);
        if (review.time && review.time < since) {
          older = true;
          continue;
        }
        if (!review.canReply) continue;
        if (!review.title && !review.liked && !review.disliked) {
          skippedNoText++;
          continue;
        }
        review.lang = await replyLanguage(card);
        review.page = page;
        found.push(review);
      }
      if (older) break;
      const next = nextPageButton();
      if (!next) break;
      const before = { first: firstId(), pager: pagerText() };
      next.click();
      await afterListChange(before);
    }
    await goToFirstPage();
    return { reviews: found, skippedNoText };
  }

  // Puts each draft into its review's reply box on the page being shown.
  async function fill({ drafts }) {
    let filled = 0;
    const answered = [];
    for (const card of cards()) {
      const id = cardId(card);
      if (!(id in drafts)) continue;
      const box = await openReply(card);
      if (!box) {
        answered.push(id);
        continue;
      }
      setBox(box, drafts[id]);
      filled++;
    }
    cards()
      .find((c) => cardId(c) in drafts && c.querySelector("textarea"))
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
    return { filled, answered, onPage: cards().map(cardId) };
  }

  // Moves forward to the next page holding a draft and fills it there. Past the look-back
  // period or the last page it starts again from page 1, and stops back where it started.
  async function nextWithDrafts({ drafts, since }) {
    // Leaving the page would wipe replies filled but not sent yet.
    if (cards().some((c) => c.querySelector("textarea")?.value.trim())) return { unsent: true, filled: 0, answered: [], onPage: cards().map(cardId) };
    const start = firstId();
    const answered = [];
    let wrapped = false;
    for (let i = 0; i < MAX_PAGES * 2; i++) {
      const tooOld = cards().some((c) => (readCard(c).time || Infinity) < since);
      const next = tooOld ? null : nextPageButton();
      if (next) {
        const before = { first: firstId(), pager: pagerText() };
        next.click();
        await afterListChange(before);
      } else if (!wrapped) {
        wrapped = true;
        await goToFirstPage();
      } else break;
      if (wrapped && firstId() === start) break;
      if (!cards().some((c) => cardId(c) in drafts)) continue;
      const result = await fill({ drafts });
      answered.push(...result.answered);
      if (result.filled) return { ...result, answered, where: currentPage() };
    }
    return { filled: 0, answered, onPage: cards().map(cardId), where: currentPage() };
  }
  const currentPage = () =>
    `page ${document.querySelector(".bui-pagination__item--active")?.textContent.trim() || "?"}`;

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    const job =
      msg.type === "scan" ? scan(msg) : msg.type === "fill" ? fill(msg) : msg.type === "nextDrafts" ? nextWithDrafts(msg) : null;
    if (!job) return false;
    job.then((result) => reply({ ok: true, ...result })).catch((e) => reply({ ok: false, error: String(e?.message || e) }));
    return true;
  });
})();
