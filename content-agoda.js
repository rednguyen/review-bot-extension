// Runs inside Agoda Partner Portal's Guest reviews page (portal.agoda.com/…/app/setting/review/<id>).
// Injected by the side panel on demand. Agoda shows one review at a time in a pop-up, so filling
// opens the next drafted review's pop-up, sets the reply language and fills the box.
// It never clicks "Submit reply".
(() => {
  if (window.__reviewDrafterAgodaLoaded) return;
  window.__reviewDrafterAgodaLoaded = true;

  const MAX_PAGES = 40;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeout = 10000, step = 120) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const value = fn();
      if (value) return value;
      await sleep(step);
    }
    return null;
  }
  const progress = (message) => chrome.runtime.sendMessage({ type: "progress", message }).catch(() => {});
  const text = (el) => (el ? el.innerText.trim() : "");
  const visible = (el) => !!el && el.offsetParent !== null;
  // The portal can be in English or Vietnamese (/en-us/ or /vi-vn/ in the address), so the words
  // the extension looks for are listed in both. Accents are compared in one Unicode form.
  const LABELS = {
    Reply: ["Reply", "Câu trả lời"],
    "Without replies": ["Without replies", "Không có câu trả lời"],
    "Discard changes": ["Discard changes", "Bỏ qua thay đổi"],
  };
  const norm = (s) => (s || "").normalize("NFC").trim().toLowerCase();
  const says = (el, label) => !!el && (LABELS[label] || [label]).map(norm).includes(norm(el.textContent));
  // "Reviewed Jul 19, 2026" or "Đã nhận xét vào 19 tháng 7, 2026".
  function reviewedDate(dialog) {
    const t = dialog.innerText.normalize("NFC");
    const en = t.match(/Reviewed ([A-Z][a-z]+ \d{1,2}, \d{4})/)?.[1];
    if (en) return { date: en, time: Date.parse(en) || 0 };
    const vi = t.match(/Đã nhận xét vào (\d{1,2}) tháng (\d{1,2}),? (\d{4})/);
    if (vi) return { date: vi[0].replace("Đã nhận xét vào ", ""), time: new Date(+vi[3], +vi[2] - 1, +vi[1]).getTime() };
    return { date: "", time: 0 };
  }

  const cards = () => [...document.querySelectorAll("[data-testid=review-card]")];
  const cardId = (card) => text(card.querySelector("[data-testid=booking-id]"));
  const firstId = () => (cards()[0] ? cardId(cards()[0]) : "");
  const actionLink = (card) => card.querySelector("[data-testid=review-details-link]");
  // Answered: the button says "Edit reply", or (right after submitting, before Agoda refreshes the
  // list) the reply shows under the review while the button still says "Reply". Reviews submitted
  // in this tab are also remembered.
  const submitted = new Set();
  const isUnanswered = (card) =>
    says(actionLink(card), "Reply") && !card.querySelector("[data-testid=review-reply]:not(textarea)") && !submitted.has(cardId(card));

  // Remember a review as answered when "Submit reply" is pressed in its pop-up.
  document.addEventListener(
    "click",
    (e) => {
      const submit = e.target.closest?.("[data-testid=review-submit-reply]");
      if (!submit) return;
      const dialog = submit.closest("[role=dialog]");
      const bid = dialog?.innerText.match(/BID:\s*(\d+)/)?.[1];
      if (bid && dialog.querySelector("textarea[data-testid=review-reply]")?.value.trim()) submitted.add(bid);
    },
    true,
  );

  const openDialog = () =>
    [...document.querySelectorAll("[role=dialog]")].find((d) => visible(d) && d.querySelector("textarea[data-testid=review-reply]"));

  async function openReview(card) {
    if (openDialog()) await closeDialog();
    actionLink(card).click();
    return waitFor(openDialog, 8000);
  }

  // Closes the pop-up. Only used on pop-ups the extension opened and left untouched, so
  // "Discard changes?" (if Agoda asks) loses nothing.
  async function closeDialog() {
    const dialog = openDialog();
    if (!dialog) return;
    [...dialog.querySelectorAll("[aria-label=close]")].find(visible)?.click();
    await sleep(300);
    [...document.querySelectorAll("button")].find((b) => visible(b) && says(b, "Discard changes"))?.click();
    await waitFor(() => !openDialog(), 5000);
  }

  function readDialog(dialog, card) {
    const reviewed = reviewedDate(dialog);
    const scores = [...dialog.querySelectorAll("[data-testid$=-title][data-testid^=review-score-accordion-progress-score-]")].map((t) => {
      const score = dialog.querySelector(`[data-testid="${t.dataset.testid.replace(/-title$/, "-score")}"]`);
      return `${text(t)} ${text(score)}`;
    });
    return {
      id: cardId(card),
      platform: "agoda",
      guest: text(card.querySelector("[data-testid=reviewer-name]")),
      country: text(card.querySelector("[data-testid=reviewer-country-name]")),
      score: text(card.querySelector("[data-testid=review-score]")),
      scale: 10,
      date: reviewed.date,
      time: reviewed.time,
      title: text(dialog.querySelector("[data-testid=review-title]")),
      liked: text(dialog.querySelector("[data-testid=review-text]")),
      disliked: "",
      scores,
      traveller: text(card.querySelector("[data-testid=traveler-type]")),
      room: text(card.querySelector("[data-testid=room-type]")),
    };
  }

  // ---------- list: "Without replies", paging ----------
  async function afterListChange(before) {
    await waitFor(() => firstId() && firstId() !== before, 15000);
    await sleep(400);
  }
  async function showUnansweredOnly() {
    const chips = [...document.querySelectorAll("button")].filter((b) => !b.closest("[data-testid=review-card]"));
    if (chips.some((b) => says(b, "Without replies"))) return; // already on
    const chip =
      document.querySelector("[data-element-name=ycs-review-reply-advanced-filter-chip]") ||
      chips.find((b) => says(b, "Reply"));
    if (!chip) return;
    (chip.matches("button") ? chip : chip.querySelector("button") || chip).click();
    const option = await waitFor(
      () => [...document.querySelectorAll("li, [role=option], [role=menuitem]")].find((o) => visible(o) && says(o, "Without replies")),
      4000,
    );
    if (!option) return;
    const before = firstId();
    (option.querySelector("input, button") || option).click();
    await afterListChange(before);
  }
  async function turnPage(label) {
    const button = document.querySelector(`button[aria-label="${label}"]`);
    if (!button || button.disabled) return false;
    const before = firstId();
    button.click();
    await afterListChange(before);
    return true;
  }
  async function goToFirstPage() {
    const one = document.querySelector('button[aria-label="Page 1"]');
    if (!one || one.getAttribute("aria-current") === "true") return;
    const before = firstId();
    one.click();
    await afterListChange(before);
  }
  const currentPage = () => `page ${document.querySelector("button[aria-current=true]")?.textContent.trim() || "?"}`;

  // ---------- scan ----------
  async function scan({ since }) {
    progress("Showing reviews without replies…");
    await closeDialog();
    await showUnansweredOnly();
    await goToFirstPage();
    const found = [];
    let skippedNoText = 0;
    for (let page = 1; page <= MAX_PAGES; page++) {
      if (!cards().length) break;
      let older = false;
      for (const card of cards()) {
        if (!isUnanswered(card)) continue;
        progress(`Reading page ${page}: ${text(card.querySelector("[data-testid=reviewer-name]"))}…`);
        const dialog = await openReview(card);
        if (!dialog) continue;
        const review = readDialog(dialog, card);
        await closeDialog();
        if (review.time && review.time < since) {
          older = true; // newest first: everything after this is older too
          break;
        }
        if (!review.title && !review.liked) {
          skippedNoText++;
          continue;
        }
        review.page = page;
        found.push(review);
      }
      if (older || !(await turnPage("Go to next page"))) break;
    }
    await goToFirstPage();
    return { reviews: found, skippedNoText };
  }

  // ---------- fill: one review at a time ----------
  async function setLanguage(dialog, label) {
    if (!label) return true;
    const button = dialog.querySelector("[data-element-name=ycs-review-detail-reply-language-dropdown]");
    if (!button) return false;
    if (button.textContent.trim() === label) return true;
    button.click();
    const option = await waitFor(
      () => [...document.querySelectorAll("li")].find((o) => visible(o) && o.textContent.trim() === label),
      3000,
    );
    if (!option) {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return false;
    }
    (option.querySelector("input, button") || option).click();
    await sleep(300);
    return button.textContent.trim() === label;
  }

  function setBox(box, value) {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(box, value);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // Opens the first drafted, unanswered review on this page and fills it.
  async function fill({ drafts, langs = {} }) {
    const answered = cards()
      .filter((c) => cardId(c) in drafts && !isUnanswered(c))
      .map(cardId);
    const onPage = cards().map(cardId);
    const open = openDialog();
    if (open && open.querySelector("textarea[data-testid=review-reply]").value.trim()) {
      return { filled: 0, answered, onPage, busy: true };
    }
    const card = cards().find((c) => cardId(c) in drafts && isUnanswered(c));
    if (!card) return { filled: 0, answered, onPage };
    const id = cardId(card);
    const dialog = await openReview(card);
    if (!dialog) throw new Error("The review pop-up did not open. Reload the page and try again.");
    const languageSet = await setLanguage(dialog, langs[id]);
    setBox(dialog.querySelector("textarea[data-testid=review-reply]"), drafts[id]);
    return { filled: 1, answered, onPage, opened: id, guest: text(card.querySelector("[data-testid=reviewer-name]")), languageSet };
  }

  // Moves forward to the next page holding a draft and opens it. Past the look-back period or
  // the last page it starts again from page 1, and stops back where it started.
  async function nextWithDrafts({ drafts, langs, maxPage = MAX_PAGES }) {
    // An open pop-up with a reply in it would be discarded.
    if (openDialog()?.querySelector("textarea[data-testid=review-reply]").value.trim())
      return { unsent: true, filled: 0, answered: [], onPage: cards().map(cardId) };
    await closeDialog();
    // The "Without replies" list goes back years: walk no further than the drafts reach.
    const pageNumber = () => Number(document.querySelector("button[aria-current=true]")?.textContent.trim()) || 1;
    const start = firstId();
    const answered = [];
    let wrapped = false;
    for (let i = 0; i < MAX_PAGES * 2; i++) {
      if (pageNumber() < maxPage + 1 && (await turnPage("Go to next page"))) {
        // moved forward
      } else if (!wrapped) {
        wrapped = true;
        await goToFirstPage();
      } else break;
      if (wrapped && firstId() === start) break;
      if (!cards().some((c) => cardId(c) in drafts)) continue;
      const result = await fill({ drafts, langs });
      answered.push(...result.answered);
      if (result.filled) return { ...result, answered, where: currentPage() };
    }
    return { filled: 0, answered, onPage: cards().map(cardId), where: currentPage() };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg.site !== "agoda") return false;
    const job =
      msg.type === "scan" ? scan(msg) : msg.type === "fill" ? fill(msg) : msg.type === "nextDrafts" ? nextWithDrafts(msg) : null;
    if (!job) return false;
    job.then((result) => reply({ ok: true, ...result })).catch((e) => reply({ ok: false, error: String(e?.message || e) }));
    return true;
  });
})();
