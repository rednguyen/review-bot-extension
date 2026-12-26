import { DEFAULT_SETTINGS, draftReply, draftMessageReply, generalizeExample, translateText, draftPastedReply } from "./prompt.js";
import { examplesConfigured, loadExamples, saveExample } from "./examples.js";
import { L, tr, getLang, setLang, defaultLang, translatePage } from "./i18n.js";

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
  $("supabaseKeyState").textContent = settings.supabaseKey ? L("Key saved ✓. Leave this empty to keep it.", "Đã lưu khoá ✓. Để trống để giữ khoá cũ.") : "";
  $("keyState").textContent = settings.apiKey
    ? L("Key saved ✓. Leave this empty to keep it, or paste a new key to replace it.", "Đã lưu khoá ✓. Để trống để giữ khoá cũ, hoặc dán khoá mới để thay.")
    : L("No key saved yet.", "Chưa có khoá nào được lưu.");
  $("pinState").textContent = pin
    ? L("Leave the PIN empty to keep the current one.", "Để trống mã PIN để giữ mã hiện tại.")
    : L("Choose a PIN (at least 4 digits). You'll need it to open Settings.", "Chọn mã PIN (ít nhất 4 số). Cần mã này để mở Cài đặt.");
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
  $("unlockError").textContent = L("Wrong PIN.", "Sai mã PIN.");
  // Slow down guessing.
  $("unlockBtn").disabled = true;
  setTimeout(() => ($("unlockBtn").disabled = false), Math.min(30000, 1000 * 2 ** failedTries));
}
// ---------- which tab are we on ----------
const EXPEDIA = "apps.expediapartnercentral.com";
const TRIPADVISOR = new Set(["www.tripadvisor.com", "www.tripadvisor.com.vn"]); // English and Vietnamese
// Guest messages pages: which one a URL is, or null.
const INBOXES = {
  "booking-inbox": { name: "Booking.com messages", vi: "Tin nhắn Booking.com", script: "content-booking-inbox.js" },
  "agoda-inbox": { name: "Agoda messages", vi: "Tin nhắn Agoda", script: "content-agoda-inbox.js" },
  "expedia-inbox": { name: "Expedia messages", vi: "Tin nhắn Expedia", script: "content-expedia-inbox.js" },
  "whatsapp-inbox": { name: "WhatsApp messages", vi: "Tin nhắn WhatsApp", script: "content-whatsapp.js" },
  "freshdesk-inbox": { name: "Freshdesk email", vi: "Email Freshdesk", script: "content-freshdesk.js" },
};
const inboxOf = (url) => {
  try {
    const u = new URL(url);
    if (u.hostname === "admin.booking.com" && u.pathname.endsWith("/manage/messaging/inbox.html")) return "booking-inbox";
    if (u.hostname === "portal.agoda.com" && u.pathname.includes("/app/hermes/inbox/")) return "agoda-inbox";
    // The message list (/supply/inbox) and an open conversation (/lodging/conversations/…).
    if (u.hostname === EXPEDIA && (u.pathname.startsWith("/supply/inbox") || u.pathname.startsWith("/lodging/conversations/"))) return "expedia-inbox";
    if (u.hostname === "web.whatsapp.com") return "whatsapp-inbox";
    // Any Freshdesk agent page (the ticket list too, so the panel can say "open a ticket").
    if (u.hostname.endsWith(".freshdesk.com") && u.pathname.startsWith("/a/")) return "freshdesk-inbox";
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
            { url: `https://portal.agoda.com/mldc/en-us/app/setting/review/${id}`, label: L("Go to Agoda Guest reviews", "Mở đánh giá Agoda") },
            { url: `https://portal.agoda.com/mldc/en-us/app/hermes/inbox/ycs/${id}`, label: L("Go to Agoda Guest messages", "Mở tin nhắn Agoda") },
          ]
        : [];
    }
    if (TRIPADVISOR.has(u.hostname)) {
      // Owner pages carry the property as ?locationId=… or …-d1234567-… in the path.
      const id = u.searchParams.get("locationId") || u.pathname.match(/-d(\d+)-/)?.[1];
      return id ? [{ url: `https://${u.hostname}/reviews?locationId=${id}&screen=allreviews`, label: L("Go to Tripadvisor reviews", "Mở đánh giá Tripadvisor") }] : [];
    }
    if (u.hostname === EXPEDIA) {
      // Partner Central pages carry the property as ?htid=… or ?propertyId=….
      const id = u.searchParams.get("propertyId") || u.searchParams.get("htid");
      return id
        ? [
            { url: `https://${EXPEDIA}/supply/reviews/post-stay-reviews?propertyId=${id}`, label: L("Go to Expedia Reviews", "Mở đánh giá Expedia") },
            { url: `https://${EXPEDIA}/supply/inbox?propertyId=${id}`, label: L("Go to Expedia Messages", "Mở tin nhắn Expedia") },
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
    return [page("reviews.html", L("Go to Booking.com Guest Reviews", "Mở đánh giá Booking.com")), page("messaging/inbox.html", L("Go to Booking.com Messages", "Mở tin nhắn Booking.com"))];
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
    $("siteName").textContent = L(INBOXES[inbox].name, INBOXES[inbox].vi);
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
  $("fill").textContent = ONE_AT_A_TIME.has(site) ? FILL_ONE() : FILL_PAGE();
  $("siteName").textContent = onPage ? L(`${SITES[site].name} reviews`, `Đánh giá ${SITES[site].name}`) : "Laluna Assistant";
  $("scan").disabled = busy || !onPage;
  $("fill").disabled = busy || !onPage || !Object.keys(reviews).length;
  $("nextDrafts").disabled = busy || !onPage || !Object.keys(reviews).length;
  $("clearReviews").disabled = busy;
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
    status(L("Open the reviews page of Booking.com, Google, Agoda, Tripadvisor or Expedia first.", "Hãy mở trang đánh giá của Booking.com, Google, Agoda, Tripadvisor hoặc Expedia trước."), true);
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
    status(L("Open the guest messages page of Booking.com, Agoda or Expedia, WhatsApp Web or a Freshdesk ticket first.", "Hãy mở trang tin nhắn của khách trên Booking.com, Agoda, Expedia, WhatsApp Web hoặc một ticket Freshdesk trước."), true);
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
  $("msgGuest").textContent = message.guest || (message.convo?.platform === "WhatsApp" && message.ref) || L("Guest", "Khách");
  const platform = message.convo?.platform;
  $("msgMeta").textContent =
    !message.ref || platform === "WhatsApp" ? "" : platform === "Freshdesk" ? `Ticket ${message.ref}` : L(`Booking ${message.ref}`, `Đặt phòng ${message.ref}`);
  $("msgDraft").value = message.text;
  $("msgCount").textContent = chars(message.text.length);
  $("todo").replaceChildren(...message.todo.map((t) => el("li", { textContent: t })));
  $("todoBox").hidden = !message.todo.length;
}
$("msgDraft").addEventListener("input", () => {
  if (!message) return;
  message.text = $("msgDraft").value;
  $("msgCount").textContent = chars(message.text.length);
});

async function fillMessage(tab, replace = "") {
  const result = await askInbox(tab, { type: "fill", text: message.text, ref: message.ref, replace });
  if (result.otherConversation)
    return status(
      L(
        `This draft is for ${message.guest || "another guest"}: open that conversation, or press Draft reply for this one.`,
        `Bản nháp này dành cho ${message.guest || "một khách khác"}: hãy mở cuộc trò chuyện đó, hoặc bấm “Soạn trả lời” cho cuộc trò chuyện này.`,
      ),
      true,
    );
  if (result.notEmpty) return status(L("The reply box on the page already has text: clear it, then press “Fill reply box”.", "Ô trả lời trên trang đã có chữ: hãy xoá đi, rồi bấm “Điền vào ô trả lời”."), true);
  message.filled = message.text;
  status(
    (message.todo.length
      ? L("Filled the reply box. Do the to-do items first, check the text, then press Send.", "Đã điền vào ô trả lời. Làm các việc cần làm trước, kiểm tra nội dung, rồi bấm Gửi.")
      : L("Filled the reply box. Check the text, then press Send.", "Đã điền vào ô trả lời. Kiểm tra nội dung, rồi bấm Gửi.")) + (result.note ? ` ${result.note}` : ""),
  );
}

// redraft: true when "Redraft" was pressed, so the staff note and the previous draft are used.
async function draftMessage(redraft = false) {
  if (!settings.apiKey) return status(L("Not set up yet: ask your manager to add the DeepSeek key.", "Chưa được cài đặt: nhờ quản lý thêm khoá DeepSeek."), true);
  const tab = await onInbox();
  if (!tab) return;
  setBusy(true);
  try {
    const before = message; // this inbox's draft when the button was pressed
    const previous = before?.filled || ""; // the draft this panel last put in the box
    status(L("Reading the conversation…", "Đang đọc cuộc trò chuyện…"));
    const convo = await askInbox(tab, { type: "read" });
    // The team's "Train Bot" examples. If Supabase can't be reached, draft without them.
    let examples = [];
    let examplesNote = "";
    try {
      examples = await loadExamples(settings);
    } catch (e) {
      examplesNote = L(` (The bot's saved examples could not be loaded: ${e.message})`, ` (Không tải được các ví dụ đã dạy Bot: ${tr(e.message)})`);
    }
    status(L("Drafting…", "Đang soạn…"));
    const sameConversation = !!before && convo.ref === before.ref;
    if (!sameConversation && shownInbox === tab.inbox) $("msgSteer").value = ""; // the note was for another guest
    const steer = redraft && sameConversation ? { instruction: $("msgSteer").value.trim(), previous: before.text } : {};
    const { text, todo, name } = await draftMessageReply(convo, settings, steer, examples);
    // Keep what the panel last put in the box: "Fill reply box" may replace it while it's untouched.
    const draft = { ref: convo.ref, guest: convo.guest || name, text, todo, convo, filled: sameConversation ? previous : "" };
    if (shownInbox !== tab.inbox) {
      // The staff switched to the other inbox while it was drafting: keep it for when they come back.
      parked[tab.inbox] = { message: draft, steer: "" };
      return status(L(`The draft for ${draft.guest || "the guest"} is ready on the other inbox's tab.`, `Bản nháp cho ${draft.guest || "khách"} đã xong, ở tab hộp thư kia.`));
    }
    message = draft;
    renderMessage();
    status(
      L(
        `Draft ready below${examples.length ? `, using ${examples.length} saved example(s)` : ""}. Check it, then press “Fill reply box” to put it on the page.`,
        `Bản nháp đã xong ở bên dưới${examples.length ? `, có dùng ${examples.length} ví dụ đã dạy` : ""}. Kiểm tra, rồi bấm “Điền vào ô trả lời” để đưa lên trang.`,
      ) + examplesNote,
    );
    if (!settings.guideline?.trim())
      status(
        `${$("status").textContent} ${L(
          "No hotel guideline is set up yet, so facts about the hotel may be missing: ask your manager to add it in Settings.",
          "Chưa có thông tin khách sạn nên bản nháp có thể thiếu thông tin: nhờ quản lý thêm trong Cài đặt.",
        )}`,
      );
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
    return status(L("Train Bot is not set up yet: ask your manager to add the configuration.", "Dạy Bot chưa được cài đặt: nhờ quản lý thêm cấu hình."), true);
  const reply = $("msgDraft").value.trim();
  if (!reply) return status(L("The draft is empty: nothing to learn from.", "Bản nháp đang trống: không có gì để Bot học."), true);
  setBusy(true);
  try {
    status(L("Removing personal details…", "Đang xoá thông tin cá nhân…"));
    const example = await generalizeExample(message.convo, reply, settings);
    status(L("Saving…", "Đang lưu…"));
    await saveExample(settings, { ...example, createdBy: $("trainerName").value.trim() });
    message.trained = true;
    status(
      L(
        `Saved. From now on the bot answers like this.\nGuest: ${example.question}\nHotel: ${example.answer}`,
        `Đã lưu. Từ giờ Bot sẽ trả lời như thế này.\nKhách: ${example.question}\nKhách sạn: ${example.answer}`,
      ),
    );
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

// Clear all: forget this site's reviews and drafts in the panel. Reply boxes on the page are left as they are.
$("clearReviews").addEventListener("click", async () => {
  store[site] = reviews = {};
  await saveReviews();
  render();
  $("empty").hidden = true;
  status(L("Cleared. Press “Find & draft” to start again.", "Đã xoá. Bấm “Tìm và soạn” để bắt đầu lại."));
  refreshPageState();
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
  $("status").textContent = tr(message);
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
  $("clearReviews").hidden = !items.length;
  for (const r of items) {
    const box = el("textarea", { value: r.draft || "", placeholder: r.error ? "" : L("Drafting…", "Đang soạn…") });
    box.addEventListener("input", () => {
      r.draft = box.value;
      count.textContent = chars(box.value.length);
      saveReviews();
    });
    const count = el("span", { className: "hint", textContent: chars((r.draft || "").length) });
    const redraft = el("button", { textContent: L("Redraft", "Soạn lại") });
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
          el("span", { className: "meta", textContent: `${r.date}${r.brand ? ` · ${r.brand}` : ""}${r.lang ? ` · ${r.lang}` : ""}${r.page ? ` · ${L("page", "trang")} ${r.page}` : ""}` }),
        ),
        el(
          "div",
          { className: "review" },
          r.title ? el("div", { className: "t", textContent: r.title }) : null,
          r.liked ? el("div", { textContent: r.scale === 5 || r.platform === "agoda" || r.platform === "expedia" ? r.liked : `☺ ${r.liked}` }) : null,
          r.translation ? el("div", { className: "hint", textContent: `${L("Google translation", "Google dịch")}: ${r.translation}` }) : null,
          r.disliked ? el("div", { className: "neg", textContent: `☹ ${r.disliked}` }) : null,
        ),
        box,
        r.error ? el("div", { className: "err", textContent: tr(r.error) }) : null,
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
      status(L(`Drafting ${++started} of ${total}…`, `Đang soạn ${started}/${total}…`));
      await draftOne(r);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
}

// ---------- buttons ----------
$("scan").addEventListener("click", async () => {
  if (!settings.apiKey) return status(L("Not set up yet: ask your manager to add the DeepSeek key.", "Chưa được cài đặt: nhờ quản lý thêm khoá DeepSeek."), true);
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
      L(
        `${found.length} unanswered review(s) since ${since.toLocaleDateString()}` +
          (skippedNoText ? `, ${skippedNoText} without text skipped` : "") +
          (failed ? `. ${failed} draft(s) failed: see below.` : `. Check the drafts, then press “${$("fill").textContent}”.`),
        `${found.length} đánh giá chưa trả lời từ ${since.toLocaleDateString("vi-VN")}` +
          (skippedNoText ? `, bỏ qua ${skippedNoText} đánh giá không có nội dung` : "") +
          (failed ? `. ${failed} bản nháp bị lỗi: xem bên dưới.` : `. Kiểm tra các bản nháp, rồi bấm “${$("fill").textContent}”.`),
      ),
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
// In Vietnamese, the page's button with the name a Vietnamese page gives it.
const sendButtonVi = () =>
  ({ google: "“Post reply” (“Đăng trả lời”)", agoda: "“Submit reply” (“Gửi câu trả lời”)", tripadvisor: "“Submit” (“Gửi”)", expedia: "“Submit” (“Gửi”)" })[site] ||
  "“Send”";
const FILL_ONE = () => L("Fill draft", "Điền bản nháp");
const FILL_PAGE = () => L("Fill this page", "Điền trang này");
const chars = (n) => L(`${n} characters`, `${n} ký tự`);
// Agoda: the reply language for its picker, per review.
function pendingLangs() {
  const langs = {};
  for (const r of Object.values(reviews)) if (r.replyLang) langs[r.id] = r.replyLang;
  return langs;
}
// Agoda and Tripadvisor fill one review at a time.
function oneFilledMessage({ guest, languageSet }) {
  const left = Object.values(reviews).filter((r) => r.draft && !r.answered).length - 1;
  return L(
    `Opened ${guest ? `${guest}'s review` : "the review"} and filled the reply` +
      (languageSet === false ? " (set the Reply language yourself)" : "") +
      (site === "expedia"
        ? `. Check it, tick “I have not included any of the traveler's personal information”, and press Submit.`
        : `. Check it and press ${sendButton()}.`) +
      (left > 0 ? ` Then press “Fill draft” for the next one.` : ""),
    `Đã mở đánh giá của ${guest || "khách"} và điền trả lời` +
      (languageSet === false ? " (hãy tự chọn Ngôn ngữ của câu trả lời)" : "") +
      (site === "expedia"
        ? `. Kiểm tra, đánh dấu ô xác nhận không có thông tin cá nhân của khách, rồi bấm ${sendButtonVi()}.`
        : `. Kiểm tra rồi bấm ${sendButtonVi()}.`) +
      (left > 0 ? ` Sau đó bấm “Điền bản nháp” cho đánh giá tiếp theo.` : ""),
  );
}

$("nextDrafts").addEventListener("click", async () => {
  const drafts = pendingDrafts();
  if (!Object.keys(drafts).length) return status(L("No drafts waiting.", "Không có bản nháp nào đang chờ."));
  const tab = await onReviewsPage();
  if (!tab) return;
  setBusy(true);
  try {
    status(L("Looking for the next page with drafts…", "Đang tìm trang tiếp theo có bản nháp…"));
    const maxPage = Math.max(1, ...Object.values(reviews).filter((r) => drafts[r.id]).map((r) => r.page || 1));
    const result = await ask(tab, { type: "nextDrafts", drafts, langs: pendingLangs(), maxPage, since: lookBackStart().getTime(), from: settings.hotelName });
    if (result.unsent)
      return status(
        L(
          `A reply on this page has text that isn't sent yet: press ${sendButton()} (or clear it) first.`,
          `Một ô trả lời trên trang này có chữ chưa gửi: hãy bấm ${sendButtonVi()} (hoặc xoá đi) trước.`,
        ),
        true,
      );
    const { filled, answered, where } = result;
    for (const id of answered) if (reviews[id]) reviews[id].answered = true;
    await saveReviews();
    render();
    const left = Object.values(reviews).filter((r) => r.draft && !r.answered).length;
    status(
      filled
        ? ONE_AT_A_TIME.has(site)
          ? `${L("Moved to", "Đã chuyển đến")} ${where.replace(/^page/, L("page", "trang"))}. ${oneFilledMessage(result)}`
          : L(
              `Moved to ${where} and filled ${filled} reply box(es). Read each one and press ${sendButton()} on the page.`,
              `Đã chuyển đến ${where.replace(/^page/, "trang")} và điền ${filled} ô trả lời. Đọc từng ô rồi bấm ${sendButtonVi()} trên trang.`,
            )
        : left
          ? L(
              "No other page has drafts waiting. The rest may be on this page: press “Fill this page”, or run “Find & draft” again.",
              "Không còn trang nào khác có bản nháp. Số còn lại có thể ở trang này: bấm “Điền trang này”, hoặc bấm lại “Tìm và soạn”.",
            )
          : L("All drafts are done.", "Đã xong tất cả bản nháp."),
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
    if (result.busy) return status(L("A review is open with a reply in it: submit it or close it first.", "Đang có một đánh giá mở với câu trả lời chưa gửi: hãy gửi hoặc đóng nó trước."), true);
    status(
      filled && ONE_AT_A_TIME.has(site)
        ? oneFilledMessage(result)
        : filled
        ? L(
            `Filled ${filled} reply box(es). Read each one and press ${sendButton()} on the page.` +
              (elsewhere ? ` ${elsewhere} more are on other pages: after posting, press “Next page with drafts”.` : ""),
            `Đã điền ${filled} ô trả lời. Đọc từng ô rồi bấm ${sendButtonVi()} trên trang.` +
              (elsewhere ? ` Còn ${elsewhere} đánh giá ở các trang khác: sau khi đăng, bấm “Trang tiếp theo có bản nháp”.` : ""),
          )
        : elsewhere
          ? L("None of the drafted reviews are on this page. Press “Next page with drafts”.", "Không có đánh giá nào đã soạn ở trang này. Bấm “Trang tiếp theo có bản nháp”.")
          : L("Nothing to fill.", "Không có gì để điền."),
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
    if (!/^\d{4,}$/.test(newPin)) return status(L("The PIN must be at least 4 digits.", "Mã PIN phải có ít nhất 4 số."), true);
    if (newPin !== $("pinRepeat").value) return status(L("The two PINs don't match.", "Hai mã PIN không khớp."), true);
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
  status(settings.apiKey ? L("Settings saved and locked.", "Đã lưu và khoá cài đặt.") : L("Saved and locked, but there is still no DeepSeek key.", "Đã lưu và khoá, nhưng vẫn chưa có khoá DeepSeek."));
});

// ---------- Translate box ----------
// Any text into Vietnamese with DeepSeek, so staff don't need Google Translate.
// Nothing is put on the page; the result is only shown here to read or copy.
function trStatus(message, isError = false) {
  $("trStatus").textContent = tr(message);
  $("trStatus").classList.toggle("err", isError);
}
const trButtons = ["trGo", "trRedraft"];
function trBusy(value) {
  for (const id of trButtons) $(id).disabled = value;
}
let trReplyLang = null; // the language DeepSeek found in the guest's message
function showReplyLang() {
  const name = trReplyLang && (getLang() === "vi" ? trReplyLang.languageVi || trReplyLang.language : trReplyLang.language);
  $("trReplyLang").textContent = name ? L(`(in ${name})`, `(bằng ${name})`) : "";
}
let trDraftFor = ""; // the pasted text the reply below was drafted for
async function draftPasted(text, redraft = false) {
  let examples = [];
  try {
    examples = await loadExamples(settings);
  } catch {
    // Draft without the Train Bot examples.
  }
  const steer = redraft ? { instruction: $("trNote").value.trim(), previous: $("trReplyText").value } : {};
  const r = await draftPastedReply(text, settings, steer, examples);
  trDraftFor = text;
  if (!redraft) $("trNote").value = "";
  $("trReplyText").value = r.text;
  $("trReplyVi").value = r.vietnamese;
  trReplyLang = r;
  showReplyLang();
  $("trTodo").replaceChildren(...r.todo.map((t) => el("li", { textContent: t })));
  $("trTodoBox").hidden = !r.todo.length;
  $("trReply").hidden = false;
}
function trReady() {
  const text = $("trInput").value.trim();
  if (!text) return trStatus(L("Paste or type some text first.", "Hãy dán hoặc gõ nội dung cần dịch trước."), true), "";
  if (!settings.apiKey) return trStatus(L("Not set up yet: ask your manager to add the DeepSeek key.", "Chưa được cài đặt: nhờ quản lý thêm khoá DeepSeek."), true), "";
  return text;
}
async function translate() {
  const text = trReady();
  if (!text) return;
  trBusy(true);
  $("trReply").hidden = true;
  // Ticked unless staff untick it for text that isn't a guest message; it starts ticked each time.
  const alsoDraft = $("trAuto").checked;
  trStatus(alsoDraft ? L("Translating and drafting a reply…", "Đang dịch và soạn câu trả lời…") : L("Translating…", "Đang dịch…"));
  try {
    const [translation, drafted] = await Promise.allSettled([
      translateText(text, settings),
      alsoDraft ? draftPasted(text) : Promise.resolve(),
    ]);
    if (translation.status === "rejected") throw translation.reason;
    $("trOutput").value = translation.value;
    $("trOutput").hidden = $("trCopyRow").hidden = false;
    trStatus(drafted.status === "rejected" ? L(`Translated, but the reply could not be drafted: ${drafted.reason.message}`, `Đã dịch, nhưng không soạn được câu trả lời: ${tr(drafted.reason.message)}`) : "", drafted.status === "rejected");
  } catch (e) {
    trStatus(e.message, true);
  } finally {
    trBusy(false);
  }
}
// Redraft: a new reply to the same text, following the staff's note.
async function redraft() {
  const text = trReady();
  if (!text) return;
  trBusy(true);
  trStatus(L("Drafting a reply…", "Đang soạn câu trả lời…"));
  try {
    await draftPasted(text, trDraftFor === text);
    trStatus("");
  } catch (e) {
    trStatus(e.message, true);
  } finally {
    trBusy(false);
  }
}
$("trGo").addEventListener("click", translate);
// Open or folded: remembered on this computer.
$("translator").addEventListener("toggle", () => chrome.storage.local.set({ trOpen: $("translator").open }));
$("trRedraft").addEventListener("click", redraft);
// Copies a text box: the selection copy is instant; the clipboard API is the fallback.
function copyBox(id) {
  const box = $(id);
  box.select();
  if (!document.execCommand("copy")) navigator.clipboard?.writeText(box.value).catch(() => {});
  box.setSelectionRange(0, 0);
}
$("trCopyReply").addEventListener("click", () => {
  copyBox("trReplyText");
  trStatus(L("Reply copied. Paste it to the guest, check it, then send it yourself.", "Đã sao chép câu trả lời. Dán vào tin nhắn cho khách, kiểm tra, rồi tự bấm gửi."));
});
$("trInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) translate();
});
$("trClear").addEventListener("click", () => {
  $("trInput").value = $("trOutput").value = "";
  $("trOutput").hidden = $("trCopyRow").hidden = $("trReply").hidden = true;
  $("trNote").value = "";
  trDraftFor = "";
  trStatus("");
  $("trInput").focus();
});
$("trCopy").addEventListener("click", () => {
  copyBox("trOutput");
  trStatus(L("Copied.", "Đã sao chép."));
});

// Language of the panel: chosen on this computer, or Chrome's own until then. Anyone can change it.
async function applyLanguage(value) {
  setLang(value);
  $("lang").value = getLang();
  translatePage();
  render();
  renderMessage();
  showReplyLang();
  if ($("status").classList.contains("error") || $("status").textContent) status("");
  await refreshPageState();
}
$("lang").addEventListener("change", () => {
  chrome.storage.local.set({ lang: $("lang").value });
  applyLanguage($("lang").value);
});

await load();
if ((await chrome.storage.local.get("trOpen")).trOpen) $("translator").open = true;
setLang((await chrome.storage.local.get("lang")).lang || defaultLang());
$("lang").value = getLang();
translatePage();
render();
await refreshPageState();
