// Runs inside Tripadvisor's owner reviews page (www.tripadvisor.com/reviews?locationId=…).
// Injected by the side panel on demand. Tripadvisor opens one review at a time, with its reply
// box under it, so filling opens the next drafted review and fills its box.
// It never clicks "Submit".
(() => {
  if (window.__reviewDrafterTripadvisorLoaded) return;
  window.__reviewDrafterTripadvisorLoaded = true;

  const MAX_PAGES = 40;
  const DATE = /\b([A-Z][a-z]{2,8}\.? \d{1,2}, \d{4})\b/;
  const BUBBLES = /^(\d(?:\.\d)?) of 5 bubbles$/;
  const CATEGORIES = new Set(["Value", "Rooms", "Location", "Cleanliness", "Service", "Sleep Quality", "Check-in", "Business service"]);
  const STOP_LINES = new Set(["Select as favorite", "Report Review", "Read more", "Read less"]);
  const SKIP_LINES = new Set(["Translate review", "Show original", "Show translation"]);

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
  const lines = (el) => el.innerText.split("\n").map((l) => l.trim()).filter(Boolean);
  const bubbles = (el) => el.querySelector("svg title")?.textContent.trim().match(BUBBLES)?.[1] || "";

  // A review card: a collapsed <button>, or (the one that is open) a <div> with the reply box.
  // Cards are the children of one list; find it from a card that shows bubbles and a date.
  const isCard = (el) => !!el && /of 5 bubbles/.test(el.querySelector("svg title")?.textContent || "") && DATE.test(el.innerText);
  function cards() {
    const anchor =
      [...document.querySelectorAll("button")].find(isCard) ||
      [...document.querySelectorAll("textarea")].find((t) => t.offsetParent)?.closest("div:has(svg title)");
    if (!anchor) return [];
    let card = anchor;
    // Walk up to the element whose parent holds several cards (or stop at the page).
    while (card.parentElement && card.parentElement !== document.body && [...card.parentElement.children].filter(isCard).length < 2)
      card = card.parentElement;
    return [...card.parentElement.children].filter(isCard);
  }
  const guestOf = (card) => lines(card)[0] || "";
  const dateOf = (card) => card.innerText.match(DATE)?.[1] || "";
  // No review ID on the page: the guest's username and the review date stand in for it.
  const cardId = (card) => `${guestOf(card)}|${dateOf(card)}`;
  const firstId = () => (cards()[0] ? cardId(cards()[0]) : "");
  const replyBox = (card) => [...card.querySelectorAll("textarea")].find((t) => t.offsetParent);
  const openCard = () => cards().find(replyBox);

  // Answered: a response shows on the card. Reviews submitted in this tab are also remembered,
  // since the label only appears after Tripadvisor refreshes the list.
  const submitted = new Set();
  const isUnanswered = (card) => !/\bResponse (published|pending|submitted|under review)\b/i.test(card.innerText) && !submitted.has(cardId(card));
  document.addEventListener(
    "click",
    (e) => {
      const button = e.target.closest?.("button");
      if (!button || button.textContent.trim() !== "Submit") return;
      const card = cards().find((c) => c.contains(button));
      if (card && replyBox(card)?.value.trim()) submitted.add(cardId(card));
    },
    true,
  );

  async function openReview(card) {
    const id = cardId(card);
    if (!replyBox(card)) card.click();
    return waitFor(() => cards().find((c) => cardId(c) === id && replyBox(c)), 8000);
  }

  function readCard(card) {
    const all = lines(card);
    const from = all.findIndex((l) => /^Review from /.test(l));
    // "Navi Mumbai, India • 8 contributions • 6 helpful votes", or just "3 contributions"
    const meta = from > 1 ? all[1].split("•")[0].trim() : "";
    const info = (label) => all.find((l) => l.startsWith(`${label}:`))?.slice(label.length + 1).trim() || "";
    // Category scores: a label ("Value", "Rooms"…) with its own bubbles. Reviews can also use
    // the same words as section headings in their text, so a label only counts with bubbles.
    const scores = [...card.querySelectorAll("*")]
      .filter((e) => e.childElementCount === 0 && CATEGORIES.has(e.textContent.trim()))
      .map((label) => {
        let row = label;
        for (let i = 0; i < 4 && row && !row.querySelector("svg title"); i++) row = row.parentElement;
        const score = row ? bubbles(row) : "";
        return score ? `${label.textContent.trim()} ${score}/5` : "";
      })
      .filter(Boolean);
    // Title and text run from "Review from …" to "Select as favorite", followed by the score labels
    // (and stay details): drop those from the end.
    const rest = all.slice(from + 1).filter((l) => !SKIP_LINES.has(l));
    let end = rest.findIndex((l) => STOP_LINES.has(l));
    if (end < 0) end = rest.length;
    let labelsLeft = scores.length;
    while (end > 0) {
      const l = rest[end - 1];
      if (labelsLeft > 0 && CATEGORIES.has(l)) labelsLeft--;
      else if (!/^(Date of stay|Trip type):/.test(l)) break;
      end--;
    }
    const body = rest.slice(0, end);
    const date = dateOf(card);
    return {
      id: cardId(card),
      platform: "tripadvisor",
      guest: guestOf(card),
      country: /contribution|helpful vote/i.test(meta) ? "" : meta,
      score: bubbles(card),
      scale: 5,
      date,
      time: Date.parse(date) || 0,
      title: body[0] || "",
      liked: body.slice(1).join("\n"),
      disliked: "",
      scores,
      traveller: info("Trip type"),
    };
  }

  // ---------- paging ----------
  const pageButtons = () => [...document.querySelectorAll("button")].filter((b) => /^\d+$/.test(b.textContent.trim()));
  // The current page's number button is the disabled one.
  const pageNumber = () => Number(pageButtons().find((b) => b.disabled)?.textContent.trim()) || 1;
  const currentPage = () => `page ${pageNumber()}`;
  async function afterListChange(before) {
    await waitFor(() => firstId() && firstId() !== before, 15000);
    await sleep(400);
  }
  async function nextPage() {
    const button = document.querySelector('button[aria-label="Next page"]');
    if (!button || button.disabled) return false;
    const before = firstId();
    button.click();
    await afterListChange(before);
    return true;
  }
  async function goToFirstPage() {
    const one = pageButtons().find((b) => b.textContent.trim() === "1");
    if (!one || one.disabled) return;
    const before = firstId();
    one.click();
    await afterListChange(before);
  }

  // ---------- scan ----------
  // Sorted newest first: walk the pages until a review is older than the look-back period.
  async function scan({ since }) {
    if (openCard() && replyBox(openCard()).value.trim())
      throw new Error("A review is open with a reply in it: submit it or clear it first.");
    await goToFirstPage();
    const found = [];
    let skippedNoText = 0;
    for (let page = 1; page <= MAX_PAGES; page++) {
      progress(`Reading page ${page}…`);
      const ids = cards().map((c) => ({ id: cardId(c), date: dateOf(c) }));
      if (!ids.length) break;
      let older = false;
      for (const { id, date } of ids) {
        if ((Date.parse(date) || 0) < since) {
          older = true;
          break;
        }
        const card = cards().find((c) => cardId(c) === id);
        if (!card || !isUnanswered(card)) continue;
        progress(`Reading page ${page}: ${guestOf(card)}…`);
        const open = await openReview(card);
        if (!open) continue;
        const review = readCard(open);
        if (!review.title && !review.liked) {
          skippedNoText++;
          continue;
        }
        review.page = page;
        found.push(review);
      }
      if (older || !(await nextPage())) break;
    }
    await goToFirstPage();
    return { reviews: found, skippedNoText };
  }

  // ---------- fill: one review at a time ----------
  function setBox(box, value) {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(box, value);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // Opens the first drafted, unanswered review on this page and fills it. Opening another
  // review closes the open one, so an open reply with text in it is never replaced.
  async function fill({ drafts }) {
    const answered = cards()
      .filter((c) => cardId(c) in drafts && !isUnanswered(c))
      .map(cardId);
    const onPage = cards().map(cardId);
    const open = openCard();
    if (open && replyBox(open).value.trim()) return { filled: 0, answered, onPage, busy: true };
    const card = cards().find((c) => cardId(c) in drafts && isUnanswered(c));
    if (!card) return { filled: 0, answered, onPage };
    const id = cardId(card);
    const opened = await openReview(card);
    if (!opened) throw new Error("The review did not open. Reload the page and try again.");
    setBox(replyBox(opened), drafts[id]);
    replyBox(opened).scrollIntoView({ block: "center" });
    return { filled: 1, answered, onPage, opened: id, guest: guestOf(opened) };
  }

  // Moves forward to the next page holding a draft and opens it. Past the drafts' last page or
  // the last page it starts again from page 1, and stops back where it started.
  async function nextWithDrafts({ drafts, maxPage = MAX_PAGES }) {
    if (openCard() && replyBox(openCard()).value.trim()) return { unsent: true, filled: 0, answered: [], onPage: cards().map(cardId) };
    const start = firstId();
    const answered = [];
    let wrapped = false;
    for (let i = 0; i < MAX_PAGES * 2; i++) {
      if (pageNumber() < maxPage + 1 && (await nextPage())) {
        // moved forward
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

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg.site !== "tripadvisor") return false;
    const job =
      msg.type === "scan" ? scan(msg) : msg.type === "fill" ? fill(msg) : msg.type === "nextDrafts" ? nextWithDrafts(msg) : null;
    if (!job) return false;
    job.then((result) => reply({ ok: true, ...result })).catch((e) => reply({ ok: false, error: String(e?.message || e) }));
    return true;
  });
})();
