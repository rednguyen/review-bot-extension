import { DEFAULT_SETTINGS, draftReply } from "./prompt.js";

const $ = (id) => document.getElementById(id);
const SETTING_FIELDS = ["apiKey", "model", "hotelName", "hotelPlace", "greeting", "signature", "months", "googleBusiness"];
const SITES = {
  booking: { name: "Booking.com", script: "content-booking.js" },
  google: { name: "Google", script: "content-google.js" },
  agoda: { name: "Agoda", script: "content-agoda.js" },
  tripadvisor: { name: "Tripadvisor", script: "content-tripadvisor.js" },
};
// Sites that open one review at a time: "Fill draft" fills one, not the whole page.
const ONE_AT_A_TIME = new Set(["agoda", "tripadvisor"]);
const PARALLEL = 3;

let settings = { ...DEFAULT_SETTINGS };
let store = { booking: {}, google: {}, agoda: {}, tripadvisor: {} }; // site → review id → review with draft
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
  for (const f of SETTING_FIELDS) $(f).value = f === "apiKey" ? "" : settings[f];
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
  $("apiKey").value = $("pinNew").value = $("pinRepeat").value = $("pinEntry").value = "";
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
// Which supported reviews page a URL is, or null.
const siteOf = (url) => {
  try {
    const u = new URL(url);
    if (u.hostname === "admin.booking.com" && u.pathname.endsWith("/manage/reviews.html")) return "booking";
    if (u.hostname === "business.google.com" && /\/reviews\b/.test(u.pathname)) return "google";
    if (u.hostname === "portal.agoda.com" && /\/app\/setting\/review\/\d+/.test(u.pathname)) return "agoda";
    if (u.hostname === "www.tripadvisor.com" && u.pathname === "/reviews" && u.searchParams.get("locationId")) return "tripadvisor";
  } catch {}
  return null;
};
const reviewsUrlFrom = (url) => {
  try {
    const u = new URL(url);
    if (u.hostname === "portal.agoda.com") {
      // Any Partner Portal page ends with the property ID: …/app/reporting/dashboard/1234567
      const id = u.pathname.match(/\/app\/.*\/(\d+)(?:\/|$)/)?.[1];
      return id ? { url: `https://portal.agoda.com/mldc/en-us/app/setting/review/${id}`, label: "Go to Agoda Guest reviews" } : null;
    }
    if (u.hostname === "www.tripadvisor.com") {
      // Owner pages carry the property as ?locationId=… or …-d1234567-… in the path.
      const id = u.searchParams.get("locationId") || u.pathname.match(/-d(\d+)-/)?.[1];
      return id
        ? { url: `https://www.tripadvisor.com/reviews?locationId=${id}&screen=allreviews`, label: "Go to Tripadvisor reviews" }
        : null;
    }
    if (u.hostname !== "admin.booking.com") return null;
    const hotel = u.searchParams.get("hotel_id");
    const ses = u.searchParams.get("ses");
    if (!hotel || !ses) return null;
    const r = new URL("https://admin.booking.com/hotel/hoteladmin/extranet_ng/manage/reviews.html");
    r.searchParams.set("hotel_id", hotel);
    r.searchParams.set("lang", u.searchParams.get("lang") || "xu");
    r.searchParams.set("ses", ses);
    return { url: r.toString(), label: "Go to Booking.com Guest Reviews" };
  } catch {
    return null;
  }
};
async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function refreshPageState() {
  const tab = await activeTab();
  const pageSite = tab ? siteOf(tab.url || "") : null;
  const onPage = !!pageSite;
  if (pageSite && pageSite !== site && !busy) {
    site = pageSite;
    reviews = store[site];
    chrome.storage.local.set({ site });
    render();
  }
  const goTo = tab && !onPage ? reviewsUrlFrom(tab.url || "") : null;
  $("notOnPage").hidden = onPage;
  $("goToReviews").hidden = !goTo;
  $("goToReviews").dataset.url = goTo?.url || "";
  if (goTo) $("goToReviews").textContent = goTo.label;
  $("fill").textContent = ONE_AT_A_TIME.has(site) ? "Fill draft" : "Fill this page";
  $("siteName").textContent = `${SITES[site].name} reviews`;
  $("scan").disabled = busy || !onPage;
  $("fill").disabled = busy || !onPage || !Object.keys(reviews).length;
  $("nextDrafts").disabled = busy || !onPage || !Object.keys(reviews).length;
  return { tab, onPage };
}
chrome.tabs.onActivated.addListener(refreshPageState);
chrome.tabs.onUpdated.addListener((_id, info) => {
  if (info.url || info.status === "complete") refreshPageState();
});

$("goToReviews").addEventListener("click", async () => {
  const tab = await activeTab();
  if (tab && $("goToReviews").dataset.url) chrome.tabs.update(tab.id, { url: $("goToReviews").dataset.url });
});
$("goToGoogle").addEventListener("click", async () => {
  const tab = await activeTab();
  if (tab) chrome.tabs.update(tab.id, { url: "https://business.google.com/reviews" });
});

// ---------- talking to the page ----------
async function onReviewsPage() {
  const { tab, onPage } = await refreshPageState();
  if (!onPage) {
    status("Open the reviews page of Booking.com, Google, Agoda or Tripadvisor first.", true);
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
          el("span", { className: "meta", textContent: `${r.date}${r.lang ? ` · ${r.lang}` : ""}${r.page ? ` · page ${r.page}` : ""}` }),
        ),
        el(
          "div",
          { className: "review" },
          r.title ? el("div", { className: "t", textContent: r.title }) : null,
          r.liked ? el("div", { textContent: r.scale === 5 || r.platform === "agoda" ? r.liked : `☺ ${r.liked}` }) : null,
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
const sendButton = () => ({ google: "Post reply", agoda: "Submit reply", tripadvisor: "Submit" })[site] || "Send";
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
    `. Check it and press ${sendButton()}.` +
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
    const result = await ask(tab, { type: "nextDrafts", drafts, langs: pendingLangs(), maxPage, since: lookBackStart().getTime() });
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
    const result = await ask(tab, { type: "fill", drafts, langs: pendingLangs() });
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
    if (f === "apiKey") {
      if (value) next.apiKey = value; // empty = keep the saved key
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
