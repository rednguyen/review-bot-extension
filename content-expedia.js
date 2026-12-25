// Runs inside Expedia Partner Central's reviews page (apps.expediapartnercentral.com/supply/reviews/post-stay-reviews).
// Injected by the side panel on demand. Expedia answers one review at a time in a "Respond" side
// sheet, so filling opens the next drafted review's sheet and fills its comment box.
// It never ticks the personal-information box and never clicks "Submit".
(() => {
  if (window.__reviewDrafterExpediaLoaded) return;
  window.__reviewDrafterExpediaLoaded = true;

  const MAX_LOADS = 30; // the list loads more reviews as it is scrolled
  // Partner Central can be in English or Vietnamese, so each word the extension looks for is listed in both.
  // (Dates stay in English, "Dec 18, 2026", in both.)
  const STOP_LINES = new Set([
    "Show more", "Show less", "Translate", "Show original", "See original", "Respond", "Report",
    "Hiển thị thêm", "Hiển thị ít hơn", "Ẩn bớt", "Dịch", "Xem bản gốc", "Hiển thị bản gốc", "Phản hồi", "Báo cáo", "Tất cả ảnh",
  ]);
  const RESPOND = ["Respond", "Phản hồi"];
  const NO_COMMENT = ["This guest didn't leave a comment.", "Khách này không để lại nhận xét."];
  const RES = "(?:Res #|Mã đặt phòng )(\\d+)"; // "Res #1234567890" / "Mã đặt phòng 1234567890"
  const POSTED = "(?:Posted|Gửi vào) ([A-Z][a-z]{2,8} \\d{1,2}, \\d{4})"; // "Posted Dec 18, 2026" / "Gửi vào Dec 18, 2026"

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

  // Each review is a card: <div role="article" aria-label="<guest name>">.
  const cards = () => [...document.querySelectorAll("[role=article][aria-label]")].filter((c) => new RegExp(RES).test(c.innerText.normalize("NFC")));
  const guestOf = (card) => card.getAttribute("aria-label").trim();
  const postedOf = (card) => card.innerText.normalize("NFC").match(new RegExp(POSTED))?.[1] || "";
  const cardId = (card) => card.innerText.normalize("NFC").match(new RegExp(RES))?.[1] || `${guestOf(card)}|${postedOf(card)}`;
  const respondButton = (card) => [...card.querySelectorAll("button")].find((b) => RESPOND.includes(b.textContent.normalize("NFC").trim()));

  // Unanswered: the card still has a "Respond" button. Reviews submitted in this tab are also
  // remembered, in case the list hasn't refreshed yet.
  const submitted = new Set();
  const isUnanswered = (card) => !!respondButton(card) && !submitted.has(cardId(card));

  const sheet = () => document.querySelector('[role=dialog][aria-label="Respond"], [role=dialog][aria-label="Phản hồi"]');
  const commentBox = () => sheet()?.querySelector('textarea[aria-label="Leave your comments"], textarea[aria-label="Viết nhận xét"]');
  const nameBox = () => sheet()?.querySelector("input[type=text]"); // "Your name": who the reply is from
  let openedId = ""; // the review whose sheet the extension opened last

  document.addEventListener(
    "click",
    (e) => {
      const submit = e.target.closest?.("[data-testid=supply-reviews-button--REVIEWS_RESPOND_SHEET]");
      if (submit && openedId && commentBox()?.value.trim()) submitted.add(openedId);
    },
    true,
  );

  function readCard(card) {
    const all = lines(card).map((l) => l.normalize("NFC"));
    const at = all.findIndex((l) => /^(Posted|Gửi vào) /.test(l));
    const body = [];
    for (const l of all.slice(at + 1)) {
      if (STOP_LINES.has(l) || /^Management on /.test(l)) break;
      body.push(l);
    }
    const res = all.findIndex((l) => new RegExp(`^${RES}`).test(l));
    const date = postedOf(card);
    return {
      id: cardId(card),
      platform: "expedia",
      guest: guestOf(card),
      country: "",
      score: all.find((l) => /^\d+(\.\d+)?\/10$/.test(l))?.split("/")[0] || "",
      scale: 10,
      date,
      time: Date.parse(date) || 0,
      title: "",
      liked: body.join("\n"),
      disliked: "",
      scores: [],
      stay: res >= 0 ? all[res + 1] || "" : "",
      brand: res >= 0 ? all[res + 2] || "" : "", // the site it was posted on: Expedia, Hotels…
    };
  }

  // Scrolls to the end of the list so Expedia loads the next reviews. False when nothing more came.
  async function loadMore() {
    const before = cards().length;
    cards().at(-1)?.scrollIntoView({ block: "end" });
    window.scrollTo(0, document.body.scrollHeight);
    const grew = await waitFor(() => cards().length > before, 5000);
    await sleep(300);
    return !!grew;
  }

  // ---------- scan ----------
  // Newest first: load more until a review is older than the look-back period.
  async function scan({ since }) {
    if (commentBox()?.value.trim()) throw new Error("A reply is open with text in it: submit it or clear it first.");
    const found = [];
    const seen = new Set();
    let skippedNoText = 0;
    for (let load = 0; load <= MAX_LOADS; load++) {
      progress(`Reading reviews (${cards().length} loaded)…`);
      let older = false;
      for (const card of cards()) {
        const id = cardId(card);
        if (seen.has(id)) continue;
        seen.add(id);
        const time = Date.parse(postedOf(card)) || 0;
        if (time && time < since) {
          older = true;
          break;
        }
        if (!isUnanswered(card)) continue;
        const review = readCard(card);
        if (!review.liked || NO_COMMENT.includes(review.liked)) {
          skippedNoText++;
          continue;
        }
        found.push(review);
      }
      if (older || !(await loadMore())) break;
    }
    window.scrollTo(0, 0);
    return { reviews: found, skippedNoText };
  }

  // ---------- fill: one review at a time ----------
  async function closeSheet() {
    if (!sheet()) return;
    sheet().querySelector("[data-testid=egds-toolbar-button]")?.click();
    await waitFor(() => !sheet(), 5000);
  }

  function setBox(box, value) {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), "value").set.call(box, value);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // Opens the first drafted, unanswered review that is loaded and fills its comment box.
  // from: the name the reply is signed with in "Your name" (the hotel's name from Settings).
  async function fill({ drafts, from = "" }) {
    const answered = cards()
      .filter((c) => cardId(c) in drafts && !isUnanswered(c))
      .map(cardId);
    const onPage = cards().map(cardId);
    if (commentBox()?.value.trim()) return { filled: 0, answered, onPage, busy: true };
    const card = cards().find((c) => cardId(c) in drafts && isUnanswered(c));
    if (!card) return { filled: 0, answered, onPage };
    await closeSheet(); // an empty sheet: nothing is lost
    const id = cardId(card);
    const guest = guestOf(card);
    respondButton(card).click();
    // The sheet repeats the guest's name: make sure it opened for this review.
    const box = await waitFor(() => sheet()?.innerText.includes(guest) && commentBox(), 8000);
    if (!box) throw new Error("The Respond sheet did not open. Reload the page and try again.");
    openedId = id;
    if (from && nameBox() && !nameBox().value.trim()) setBox(nameBox(), from);
    setBox(box, drafts[id]);
    box.scrollIntoView({ block: "center" });
    return { filled: 1, answered, onPage, opened: id, guest };
  }

  // The list has no pages: load further reviews until one with a draft turns up.
  async function nextWithDrafts({ drafts, from }) {
    if (commentBox()?.value.trim()) return { unsent: true, filled: 0, answered: [], onPage: cards().map(cardId) };
    const answered = [];
    for (let load = 0; load <= MAX_LOADS; load++) {
      const result = await fill({ drafts, from });
      answered.push(...result.answered);
      if (result.filled) return { ...result, answered, where: "the next drafted review" };
      if (!(await loadMore())) break;
    }
    return { filled: 0, answered, onPage: cards().map(cardId), where: "the end of the list" };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg.site !== "expedia") return false;
    const job =
      msg.type === "scan" ? scan(msg) : msg.type === "fill" ? fill(msg) : msg.type === "nextDrafts" ? nextWithDrafts(msg) : null;
    if (!job) return false;
    job.then((result) => reply({ ok: true, ...result })).catch((e) => reply({ ok: false, error: String(e?.message || e) }));
    return true;
  });
})();
