import { DEFAULT_SETTINGS, draftReply, draftMessageReply, generalizeExample } from "./prompt.js";
import { examplesConfigured, loadExamples, saveExample } from "./examples.js";

const $ = (id) => document.getElementById(id);
const SETTING_FIELDS = ["apiKey", "model", "hotelName", "hotelPlace", "greeting", "signature", "months", "googleBusiness", "guideline", "supabaseUrl", "supabaseKey"];
// Keys are never put back on screen: an empty field on save keeps the saved one.
const SECRET_FIELDS = new Set(["apiKey", "supabaseKey"]);
const SITES = {
  booking: { name: "Booking.com", script: "content-booking.js" },
  google: { name: "Google", script: "content-google.js" },
  agoda: { name: "Agoda", script: "content-agoda.js" },
  tripadvisor: { name: "Tripadvisor", script: "content-tripadvisor.js" },
  expedia: { name: "Expedia", script: "content-expedia.js" },
};
// Sites that open one review at a time: "Fill draft" fills one, not the whole page.
const ONE_AT_A_TIME = new Set(["agoda", "tripadvisor", "expedia"]);
const PARALLEL = 3;

let settings = { ...DEFAULT_SETTINGS };
let store = { booking: {}, google: {}, agoda: {}, tripadvisor: {}, expedia: {} }; // site → review id → review with draft
let site = "booking"; // the site whose list is shown
let reviews = store[site];
let pin = null; // { salt, hash } of the manager PIN
let busy = false;

// ---------- storage ----------
async function load() {
  const saved = await chrome.storage.local.get(["settings", "reviews", "pin"]);
  settings = { ...DEFAULT_SETTINGS, ...(saved.settings || {}) };
  // The first sign-off became "Best regards" with the "Dear {name}," greeting.
  if (settings.signature === "Warm regards,\nGuest Relations Team\nLaluna Hoi An Riverside Hotel & Spa") settings.signature = DEFAULT_SETTINGS.signature;
  const r = saved.reviews || {};
  // Before Google support, reviews were stored flat (Booking.com reservation number → review).
  const bySite = Object.keys(r).some((k) => k in SITES);
  store = Object.fromEntries(Object.keys(SITES).map((k) => [k, (bySite ? r[k] : k === "booking" ? r : null) || {}]));
  site = (await chrome.storage.local.get("site")).site || "booking";
  reviews = store[site];
  pin = saved.pin || null;
  showSetupState();
}
const saveReviews = () => chrome.storage.local.set({ reviews: store });

// ---------- manager PIN ----------
async function hashPin(value, salt) {
  const bytes = new TextEncoder().encode(`${salt}:${value}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function showSetupState() {
  $("setupNeeded").hidden = !!settings.apiKey || !$("settings").hidden;
}
function openSettings() {
  // Every field but the key: the saved key is never put back on screen.
  for (const f of SETTING_FIELDS) $(f).value = SECRET_FIELDS.has(f) ? "" : settings[f];
  $("supabaseKeyState").textContent = settings.supabaseKey ? "Key saved ✓. Leave this empty to keep it." : "";
  $("keyState").textContent = settings.apiKey
    ? "Key saved ✓. Leave this empty to keep it, or paste a new key to replace it."
    : "No key saved yet.";
  $("pinState").textContent = pin ? "Leave the PIN empty to keep the current one." : "Choose a PIN (at least 4 digits). You'll need it to open Settings.";
  $("pinNew").value = $("pinRepeat").value = "";
  $("unlock").hidden = true;
  $("settings").hidden = false;
  showSetupState();
}
function lockSettings() {
  $("settings").hidden = true;
  $("unlock").hidden = true;
  $("apiKey").value = $("supabaseKey").value = $("pinNew").value = $("pinRepeat").value = $("pinEntry").value = "";
  showSetupState();
}

let failedTries = 0;
async function tryUnlock() {
  const entry = $("pinEntry").value;
  $("pinEntry").value = "";
  if (pin && (await hashPin(entry, pin.salt)) === pin.hash) {
    failedTries = 0;
    $("unlockError").textContent = "";
    return openSettings();
  }
  failedTries++;
  $("unlockError").textContent = "Wrong PIN.";
  // Slow down guessing.
  $("unlockBtn").disabled = true;
  setTimeout(() => ($("unlockBtn").disabled = false), Math.min(30000, 1000 * 2 ** failedTries));
}
// ---------- which tab are we on ----------
const EXPEDIA = "apps.expediapartnercentral.com";
const TRIPADVISOR = new Set(["www.tripadvisor.com", "www.tripadvisor.com.vn"]); // English and Vietnamese
// Guest messages pages: which one a URL is, or null.
const INBOXES = {
  "booking-inbox": { name: "Booking.com messages", script: "content-booking-inbox.js" },
  "agoda-inbox": { name: "Agoda messages", script: "content-agoda-inbox.js" },
  "expedia-inbox": { name: "Expedia messages", script: "content-expedia-inbox.js" },
};
const inboxOf = (url) => {
  try {
    const u = new URL(url);
    if (u.hostname === "admin.booking.com" && u.pathname.endsWith("/manage/messaging/inbox.html")) return "booking-inbox";
    if (u.hostname === "portal.agoda.com" && u.pathname.includes("/app/hermes/inbox/")) return "agoda-inbox";
    // The message list (/supply/inbox) and an open conversation (/lodging/conversations/…).
    if (u.hostname === EXPEDIA && (u.pathname.startsWith("/supply/inbox") || u.pathname.startsWith("/lodging/conversations/"))) return "expedia-inbox";
  } catch {}
  return null;
};
// Which supported reviews page a URL is, or null.
const siteOf = (url) => {
  try {
    const u = new URL(url);
    if (u.hostname === "admin.booking.com" && u.pathname.endsWith("/manage/reviews.html")) return "booking";
    if (u.hostname === "business.google.com" && /\/reviews\b/.test(u.pathname)) return "google";
    if (u.hostname === "portal.agoda.com" && /\/app\/setting\/review\/\d+/.test(u.pathname)) return "agoda";
    if (TRIPADVISOR.has(u.hostname) && u.pathname === "/reviews" && u.searchParams.get("locationId")) return "tripadvisor";
    if (u.hostname === EXPEDIA && u.pathname.startsWith("/supply/reviews/post-stay-reviews")) return "expedia";
  } catch {}
  return null;
};
// The reviews and messages pages to offer from another page of the same site: [{ url, label }].
const goToLinks = (url) => {
  try {
    const u = new URL(url);
    if (u.hostname === "portal.agoda.com") {
      // Any Partner Portal page ends with the property ID: …/app/reporting/dashboard/1234567
      const id = u.pathname.match(/\/app\/.*\/(\d+)(?:\/|$)/)?.[1];
      return id
        ? [
            { url: `https://portal.agoda.com/mldc/en-us/app/setting/review/${id}`, label: "Go to Agoda Guest reviews" },
            { url: `https://portal.agoda.com/mldc/en-us/app/hermes/inbox/ycs/${id}`, label: "Go to Agoda Guest messages" },
          ]
        : [];
    }
    if (TRIPADVISOR.has(u.hostname)) {
      // Owner pages carry the property as ?locationId=… or …-d1234567-… in the path.
      const id = u.searchParams.get("locationId") || u.pathname.match(/-d(\d+)-/)?.[1];
      return id ? [{ url: `https://${u.hostname}/reviews?locationId=${id}&screen=allreviews`, label: "Go to Tripadvisor reviews" }] : [];
    }
    if (u.hostname === EXPEDIA) {
      // Partner Central pages carry the property as ?htid=… or ?propertyId=….
      const id = u.searchParams.get("propertyId") || u.searchParams.get("htid");
      return id
        ? [
            { url: `https://${EXPEDIA}/supply/reviews/post-stay-reviews?propertyId=${id}`, label: "Go to Expedia Reviews" },
            { url: `https://${EXPEDIA}/supply/inbox?propertyId=${id}`, label: "Go to Expedia Messages" },
          ]
        : [];
    }
    if (u.hostname !== "admin.booking.com") return [];
    const hotel = u.searchParams.get("hotel_id");
    const ses = u.searchParams.get("ses");
    if (!hotel || !ses) return [];
    const page = (path, label) => {
      const r = new URL(`https://admin.booking.com/hotel/hoteladmin/extranet_ng/manage/${path}`);
      r.searchParams.set("hotel_id", hotel);
      r.searchParams.set("lang", u.searchParams.get("lang") || "xu");
      r.searchParams.set("ses", ses);
      return { url: r.toString(), label };
    };
    return [page("reviews.html", "Go to Booking.com Guest Reviews"), page("messaging/inbox.html", "Go to Booking.com Messages")];
  } catch {
    return [];
  }
};
async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function refreshPageState() {
  const tab = await activeTab();
  const inbox = tab ? inboxOf(tab.url || "") : null;
  if (inbox && inbox !== shownInbox) {
    if (shownInbox) parked[shownInbox] = { message, steer: $("msgSteer").value };
    const back = parked[inbox] || {};
    message = back.message || null;
    $("msgSteer").value = back.steer || "";
    shownInbox = inbox;
    renderMessage();
    status("");
  }
  $("inbox").hidden = !inbox;
  $("reviewsUi").hidden = $("reviewsList").hidden = !!inbox;
  $("msgResult").hidden = !inbox || !message;
  $("draftMessage").disabled = busy;
  $("fillMessage").disabled = $("redraftMessage").disabled = $("clearMessage").disabled = busy;
  $("trainBot").disabled = busy || !!message?.trained;
  if (inbox) {
    $("notOnPage").hidden = true;
    $("siteName").textContent = INBOXES[inbox].name;
    return { tab, onPage: false, inbox };
  }
  const pageSite = tab ? siteOf(tab.url || "") : null;
  const onPage = !!pageSite;
  if (pageSite && pageSite !== site && !busy) {
    site = pageSite;
    reviews = store[site];
    chrome.storage.local.set({ site });
    render();
  }
  $("notOnPage").hidden = onPage;
  // Not on a page it works on: show only the notice (the last site's list would only confuse).
  $("reviewsUi").hidden = $("reviewsList").hidden = !onPage;
  const links = tab && !onPage ? goToLinks(tab.url || "") : [];
  // On a Booking.com, Agoda, Tripadvisor or Expedia page, offer only that site's pages.
  $("goToGoogle").hidden = links.length > 0;
  $("goToLinks").replaceChildren(
    ...links.map((l) => {
      const button = el("button", { textContent: l.label });
      button.addEventListener("click", () => chrome.tabs.update(tab.id, { url: l.url }));
      return button;
    }),
  );
  $("fill").textContent = ONE_AT_A_TIME.has(site) ? "Fill draft" : "Fill this page";
  $("siteName").textContent = onPage ? `${SITES[site].name} reviews` : "Laluna Assistant";
  $("scan").disabled = busy || !onPage;
  $("fill").disabled = busy || !onPage || !Object.keys(reviews).length;
  $("nextDrafts").disabled = busy || !onPage || !Object.keys(reviews).length;
  return { tab, onPage };
}
chrome.tabs.onActivated.addListener(refreshPageState);
chrome.tabs.onUpdated.addListener((_id, info) => {
  if (info.url || info.status === "complete") refreshPageState();
});

$("goToGoogle").addEventListener("click", async () => {
  const tab = await activeTab();
  if (tab) chrome.tabs.update(tab.id, { url: "https://business.google.com/reviews" });
});

// ---------- talking to the page ----------
async function onReviewsPage() {
  const { tab, onPage } = await refreshPageState();
  if (!onPage) {
    status("Open the reviews page of Booking.com, Google, Agoda, Tripadvisor or Expedia first.", true);
    return null;
  }
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: [SITES[site].script] });
  return tab;
}
async function ask(tab, message) {
  const res = await chrome.tabs.sendMessage(tab.id, { ...message, site });
  if (!res?.ok) throw new Error(res?.error || "The page did not answer. Reload it and try again.");
  return res;
}
// ---------- guest messages ----------
let message = null; // { ref, guest, text, todo, convo, filled } for the conversation last drafted, on the inbox shown
// Each inbox keeps its own draft: switching from Booking.com Messages to Agoda puts this one aside.
let shownInbox = null;
const parked = {}; // inbox → { message, steer }

async function onInbox() {
  const { tab, inbox } = await refreshPageState();
  if (!inbox) {
    status("Open the guest messages page of Booking.com, Agoda or Expedia first.", true);
    return null;
  }
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: [INBOXES[inbox].script] });
  tab.inbox = inbox;
  return tab;
}
async function askInbox(tab, msg) {
  const res = await chrome.tabs.sendMessage(tab.id, { ...msg, site: tab.inbox });
  if (!res?.ok) throw new Error(res?.error || "The page did not answer. Reload it and try again.");
  return res;
}
function renderMessage() {
  $("msgResult").hidden = !message;
  if (!message) return;
  $("msgGuest").textContent = message.guest || "Guest";
  $("msgMeta").textContent = message.ref ? `Booking ${message.ref}` : "";
  $("msgDraft").value = message.text;
  $("msgCount").textContent = `${message.text.length} characters`;
  $("todo").replaceChildren(...message.todo.map((t) => el("li", { textContent: t })));
  $("todoBox").hidden = !message.todo.length;
}
$("msgDraft").addEventListener("input", () => {
  if (!message) return;
  message.text = $("msgDraft").value;
  $("msgCount").textContent = `${message.text.length} characters`;
});

async function fillMessage(tab, replace = "") {
  const result = await askInbox(tab, { type: "fill", text: message.text, ref: message.ref, replace });
  if (result.otherConversation)
    return status(`This draft is for ${message.guest || "another guest"}: open that conversation, or press Draft reply for this one.`, true);
  if (result.notEmpty) return status("The reply box on the page already has text: clear it, then press “Fill reply box”.", true);
  message.filled = message.text;
  status(
    (message.todo.length
      ? "Filled the reply box. Do the to-do items first, check the text, then press Send."
      : "Filled the reply box. Check the text, then press Send.") + (result.note ? ` ${result.note}` : ""),
  );
}

// redraft: true when "Redraft" was pressed, so the staff note and the previous draft are used.
async function draftMessage(redraft = false) {
  if (!settings.apiKey) return status("Not set up yet: ask your manager to add the DeepSeek key.", true);
  const tab = await onInbox();
  if (!tab) return;
  setBusy(true);
  try {
    const before = message; // this inbox's draft when the button was pressed
    const previous = before?.filled || ""; // the draft this panel last put in the box
    status("Reading the conversation…");
    const convo = await askInbox(tab, { type: "read" });
    // The team's "Train Bot" examples. If Supabase can't be reached, draft without them.
    let examples = [];
    let examplesNote = "";
    try {
      examples = await loadExamples(settings);
    } catch (e) {
      examplesNote = ` (The bot's saved examples could not be loaded: ${e.message})`;
    }
    status("Drafting…");
    const sameConversation = !!before && convo.ref === before.ref;
    if (!sameConversation && shownInbox === tab.inbox) $("msgSteer").value = ""; // the note was for another guest
    const steer = redraft && sameConversation ? { instruction: $("msgSteer").value.trim(), previous: before.text } : {};
    const { text, todo } = await draftMessageReply(convo, settings, steer, examples);
    // Keep what the panel last put in the box: "Fill reply box" may replace it while it's untouched.
    const draft = { ref: convo.ref, guest: convo.guest, text, todo, convo, filled: sameConversation ? previous : "" };
    if (shownInbox !== tab.inbox) {
      // The staff switched to the other inbox while it was drafting: keep it for when they come back.
      parked[tab.inbox] = { message: draft, steer: "" };
      return status(`The draft for ${draft.guest || "the guest"} is ready on the other inbox's tab.`);
    }
    message = draft;
    renderMessage();
    status(
      `Draft ready below${examples.length ? `, using ${examples.length} saved example(s)` : ""}. Check it, then press “Fill reply box” to put it on the page.${examplesNote}`,
    );
    if (!settings.guideline?.trim())
      status(`${$("status").textContent} No hotel guideline is set up yet, so facts about the hotel may be missing: ask your manager to add it in Settings.`);
  } catch (e) {
    status(e.message, true);
  } finally {
    setBusy(false);
  }
}
// "Train Bot": saves the guest's question and the reply in the panel (as staff left it) as an
// example, without personal details, for every later draft on every computer.
$("trainBot").addEventListener("click", async () => {
  if (!message?.convo) return;
  if (!examplesConfigured(settings))
    return status("Train Bot is not set up yet: ask your manager to add the configuration.", true);
  const reply = $("msgDraft").value.trim();
  if (!reply) return status("The draft is empty: nothing to learn from.", true);
  setBusy(true);
  try {
    status("Removing personal details…");
    const example = await generalizeExample(message.convo, reply, settings);
    status("Saving…");
    await saveExample(settings, { ...example, createdBy: $("trainerName").value.trim() });
    message.trained = true;
    status(`Saved. From now on the bot answers like this.\nGuest: ${example.question}\nHotel: ${example.answer}`);
  } catch (e) {
    status(e.message, true);
  } finally {
    setBusy(false);
  }
});
// Who pressed Train Bot (optional), remembered on this computer.
chrome.storage.local.get("trainerName").then(({ trainerName }) => ($("trainerName").value = trainerName || ""));
$("trainerName").addEventListener("change", () => chrome.storage.local.set({ trainerName: $("trainerName").value.trim() }));

// Clear: forget the draft in the panel. The page's reply box is left as it is.
$("clearMessage").addEventListener("click", () => {
  message = null;
  $("msgSteer").value = "";
  renderMessage();
  status("");
});

$("draftMessage").addEventListener("click", () => draftMessage(false));
$("redraftMessage").addEventListener("click", () => draftMessage(true));
$("fillMessage").addEventListener("click", async () => {
  if (!message) return;
  const tab = await onInbox();
  if (!tab) return;
  try {
    await fillMessage(tab, message.filled || "");
  } catch (e) {
    status(e.message, true);
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "progress") status(msg.message);
});

// ---------- UI ----------
function status(message, isError = false) {
  $("status").textContent = message;
  $("status").classList.toggle("error", isError);
}
function setBusy(value) {
  busy = value;
  refreshPageState();
}

function el(tag, props = {}, ...children) {
  const e = Object.assign(document.createElement(tag), props);
  for (const c of children) if (c != null) e.append(c);
  return e;
}

function render() {
  const list = $("list");
  list.replaceChildren();
  const items = Object.values(reviews).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  $("empty").hidden = items.length > 0;
  for (const r of items) {
    const box = el("textarea", { value: r.draft || "", placeholder: r.error ? "" : "Drafting…" });
    box.addEventListener("input", () => {
      r.draft = box.value;
      count.textContent = `${box.value.length} characters`;
      saveReviews();
    });
    const count = el("span", { className: "hint", textContent: `${(r.draft || "").length} characters` });
    const redraft = el("button", { textContent: "Redraft" });
    redraft.addEventListener("click", () => draftOne(r, true));

    list.append(
      el(
        "li",
        { className: r.answered ? "answered" : "" },
        el(
          "div",
          { className: "top" },
          el("span", {
            className: `score${Number(r.score) / (r.scale || 10) < 0.7 ? " low" : ""}`,
            textContent: r.platform === "tripadvisor" ? `${r.score}●` : r.scale === 5 ? `${r.score}★` : r.score,
          }),
          el("span", { className: "who", textContent: `${r.guest}${r.country ? `, ${r.country}` : ""}` }),
          el("span", { className: "meta", textContent: `${r.date}${r.brand ? ` · ${r.brand}` : ""}${r.lang ? ` · ${r.lang}` : ""}${r.page ? ` · page ${r.page}` : ""}` }),
        ),
        el(
          "div",
          { className: "review" },
          r.title ? el("div", { className: "t", textContent: r.title }) : null,
          r.liked ? el("div", { textContent: r.scale === 5 || r.platform === "agoda" || r.platform === "expedia" ? r.liked : `☺ ${r.liked}` }) : null,
          r.translation ? el("div", { className: "hint", textContent: `Google translation: ${r.translation}` }) : null,
          r.disliked ? el("div", { className: "neg", textContent: `☹ ${r.disliked}` }) : null,
        ),
        box,
        r.error ? el("div", { className: "err", textContent: r.error }) : null,
        el("div", { className: "row" }, redraft, count),
      ),
    );
  }
}

// ---------- drafting ----------
async function draftOne(r, force = false) {
  if (r.draft && !force) return;
  r.error = "";
  if (force) r.draft = "";
  render();
  try {
    const { text, replyLang } = await draftReply(r, settings);
    r.draft = text;
    r.replyLang = replyLang;
  } catch (e) {
    r.error = e.message;
  }
  await saveReviews();
  render();
}

async function draftAll(items) {
  const queue = items.filter((r) => !r.draft);
  const total = queue.length;
  let started = 0;
  const worker = async () => {
    while (queue.length) {
      const r = queue.shift();
      status(`Drafting ${++started} of ${total}…`);
      await draftOne(r);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
}

// ---------- buttons ----------
$("scan").addEventListener("click", async () => {
  if (!settings.apiKey) return status("Not set up yet: ask your manager to add the DeepSeek key.", true);
  const tab = await onReviewsPage();
  if (!tab) return;
  setBusy(true);
  try {
    const since = lookBackStart();
    const scanSite = site;
    const { reviews: found, skippedNoText } = await ask(tab, {
      type: "scan",
      since: since.getTime(),
      business: settings.googleBusiness,
    });

    // Keep drafts already written; drop reviews that have since been answered or are too old.
    const next = {};
    found.forEach((r, order) => (next[r.id] = { ...r, order, draft: reviews[r.id]?.draft || "", error: "" }));
    store[scanSite] = reviews = next;
    await saveReviews();
    render();
    await draftAll(Object.values(reviews));

    const failed = Object.values(reviews).filter((r) => r.error).length;
    status(
      `${found.length} unanswered review(s) since ${since.toLocaleDateString()}` +
        (skippedNoText ? `, ${skippedNoText} without text skipped` : "") +
        (failed ? `. ${failed} draft(s) failed: see below.` : `. Check the drafts, then press “${$("fill").textContent}”.`),
      failed > 0,
    );
  } catch (e) {
    status(e.message, true);
  } finally {
    setBusy(false);
  }
});

function lookBackStart() {
  const since = new Date();
  since.setMonth(since.getMonth() - Number(settings.months || 2));
  since.setHours(0, 0, 0, 0);
  return since;
}
function pendingDrafts() {
  const drafts = {};
  for (const r of Object.values(reviews)) if (r.draft && !r.answered) drafts[r.id] = r.draft;
  return drafts;
}
const sendButton = () => ({ google: "Post reply", agoda: "Submit reply", tripadvisor: "Submit", expedia: "Submit" })[site] || "Send";
// Agoda: the reply language for its picker, per review.
function pendingLangs() {
  const langs = {};
  for (const r of Object.values(reviews)) if (r.replyLang) langs[r.id] = r.replyLang;
  return langs;
}
// Agoda and Tripadvisor fill one review at a time.
function oneFilledMessage({ guest, languageSet }) {
  const left = Object.values(reviews).filter((r) => r.draft && !r.answered).length - 1;
  return (
    `Opened ${guest ? `${guest}'s review` : "the review"} and filled the reply` +
    (languageSet === false ? " (set the Reply language yourself)" : "") +
    (site === "expedia"
      ? `. Check it, tick “I have not included any of the traveler's personal information”, and press Submit.`
      : `. Check it and press ${sendButton()}.`) +
    (left > 0 ? ` Then press “Fill draft” for the next one.` : "")
  );
}

$("nextDrafts").addEventListener("click", async () => {
  const drafts = pendingDrafts();
  if (!Object.keys(drafts).length) return status("No drafts waiting.");
  const tab = await onReviewsPage();
  if (!tab) return;
  setBusy(true);
  try {
    status("Looking for the next page with drafts…");
    const maxPage = Math.max(1, ...Object.values(reviews).filter((r) => drafts[r.id]).map((r) => r.page || 1));
    const result = await ask(tab, { type: "nextDrafts", drafts, langs: pendingLangs(), maxPage, since: lookBackStart().getTime(), from: settings.hotelName });
    if (result.unsent)
      return status(`A reply on this page has text that isn't sent yet: press ${sendButton()} (or clear it) first.`, true);
    const { filled, answered, where } = result;
    for (const id of answered) if (reviews[id]) reviews[id].answered = true;
    await saveReviews();
    render();
    const left = Object.values(reviews).filter((r) => r.draft && !r.answered).length;
    status(
      filled
        ? ONE_AT_A_TIME.has(site)
          ? `Moved to ${where}. ${oneFilledMessage(result)}`
          : `Moved to ${where} and filled ${filled} reply box(es). Read each one and press ${sendButton()} on the page.`
        : left
          ? "No other page has drafts waiting. The rest may be on this page: press “Fill this page”, or run “Find & draft” again."
          : "All drafts are done.",
    );
  } catch (e) {
    status(e.message, true);
  } finally {
    setBusy(false);
  }
});

$("fill").addEventListener("click", async () => {
  const tab = await onReviewsPage();
  if (!tab) return;
  setBusy(true);
  try {
    const drafts = pendingDrafts();
    const result = await ask(tab, { type: "fill", drafts, langs: pendingLangs(), from: settings.hotelName });
    const { filled, answered, onPage } = result;
    for (const id of answered) if (reviews[id]) reviews[id].answered = true;
    await saveReviews();
    render();
    const elsewhere = Object.values(reviews).filter((r) => !r.answered && !onPage.includes(r.id)).length;
    if (result.busy) return status("A review is open with a reply in it: submit it or close it first.", true);
    status(
      filled && ONE_AT_A_TIME.has(site)
        ? oneFilledMessage(result)
        : filled
        ? `Filled ${filled} reply box(es). Read each one and press ${sendButton()} on the page.` +
            (elsewhere ? ` ${elsewhere} more are on other pages: after posting, press “Next page with drafts”.` : "")
        : elsewhere
          ? "None of the drafted reviews are on this page. Press “Next page with drafts”."
          : "Nothing to fill.",
    );
  } catch (e) {
    status(e.message, true);
  } finally {
    setBusy(false);
  }
});

$("settingsToggle").addEventListener("click", () => {
  if (!$("settings").hidden || !$("unlock").hidden) return lockSettings();
  if (!pin) return openSettings(); // first set-up: no PIN yet
  $("unlockError").textContent = "";
  $("unlock").hidden = false;
  $("pinEntry").focus();
});
$("unlockBtn").addEventListener("click", tryUnlock);
$("pinEntry").addEventListener("keydown", (e) => e.key === "Enter" && !$("unlockBtn").disabled && tryUnlock());
$("unlockCancel").addEventListener("click", lockSettings);
$("lockBtn").addEventListener("click", lockSettings);

$("saveSettings").addEventListener("click", async () => {
  const newPin = $("pinNew").value;
  if (newPin || !pin) {
    if (!/^\d{4,}$/.test(newPin)) return status("The PIN must be at least 4 digits.", true);
    if (newPin !== $("pinRepeat").value) return status("The two PINs don't match.", true);
  }
  const next = { ...settings };
  for (const f of SETTING_FIELDS) {
    const value = $(f).value.trim();
    if (SECRET_FIELDS.has(f)) {
      if (value) next[f] = value; // empty = keep the saved key
    } else next[f] = f === "months" ? Number(value) || 2 : value;
  }
  const save = { settings: next };
  if (newPin) {
    const salt = crypto.randomUUID();
    save.pin = { salt, hash: await hashPin(newPin, salt) };
  }
  await chrome.storage.local.set(save);
  settings = next;
  if (save.pin) pin = save.pin;
  lockSettings();
  status(settings.apiKey ? "Settings saved and locked." : "Saved and locked, but there is still no DeepSeek key.");
});

await load();
render();
await refreshPageState();
