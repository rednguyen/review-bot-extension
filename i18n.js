// The side panel's own words in English or Vietnamese (the "Language" picker at the top).
// Replies to guests are not affected: they are always written in the guest's language.

// The panel's fixed text (sidepanel.html), by its English wording.
const PAGE_TEXT = {
  Settings: "Cài đặt",
  Language: "Ngôn ngữ",
  "Manager PIN": "Mã PIN quản lý",
  "Unlock settings": "Mở cài đặt",
  Cancel: "Huỷ",
  "DeepSeek API key": "Khoá API DeepSeek",
  Model: "Mô hình",
  "Hotel name": "Tên khách sạn",
  Location: "Địa điểm",
  "Greeting ({name} = guest's first name)": "Lời chào ({name} = tên của khách)",
  "Sign-off": "Lời kết",
  "Look back (months)": "Xem lại bao nhiêu tháng",
  "Google business name (only its reviews are drafted)": "Tên doanh nghiệp trên Google (chỉ soạn trả lời cho đánh giá của doanh nghiệp này)",
  "Supabase URL, for Train Bot (e.g. https://abcd1234.supabase.co)": "Địa chỉ Supabase, dùng cho Dạy Bot (ví dụ https://abcd1234.supabase.co)",
  "Supabase publishable key": "Khoá publishable của Supabase",
  "Hotel guideline, for guest messages (check-in/out, airport transfers and prices, breakfast, spa, tours, policies…)":
    "Thông tin khách sạn, dùng để trả lời tin nhắn của khách (giờ nhận/trả phòng, đưa đón sân bay và giá, bữa sáng, spa, tour, chính sách…)",
  "Repeat PIN": "Nhập lại mã PIN",
  "Save & lock": "Lưu và khoá",
  Lock: "Khoá",
  "The key is stored only in this Chrome profile, is never shown again after saving, and is sent only to api.deepseek.com.":
    "Khoá chỉ được lưu trong Chrome trên máy này, không hiện lại sau khi lưu, và chỉ được gửi tới api.deepseek.com.",
  "Not set up yet.": "Chưa được cài đặt.",
  "Ask your manager to open Settings and add the DeepSeek key.": "Nhờ quản lý mở Cài đặt và thêm khoá DeepSeek.",
  "Open a reviews or guest messages page first.": "Hãy mở trang đánh giá hoặc trang tin nhắn của khách trước.",
  "Booking.com: in the extranet, go to Guest Reviews → Guest Reviews.": "Booking.com: trong extranet, vào Đánh giá của khách → Đánh giá của khách.",
  "Google: open Business Profile Manager → Reviews.": "Google: mở Trình quản lý Trang doanh nghiệp → Bài đánh giá.",
  "Agoda: in the Partner Portal, go to Guest reviews.": "Agoda: trong Partner Portal, vào Bài đánh giá của khách.",
  "Tripadvisor: in Tripadvisor for Business (Management Center), open Reviews.": "Tripadvisor: trong Tripadvisor for Business, mở Đánh giá.",
  "Expedia: in Partner Central, go to Guest relations → Post-stay review.": "Expedia: trong Partner Central, vào Tương tác cùng khách → Nhận xét sau lưu trú.",
  "Guest messages: open Messages in the Booking.com extranet, Guest messages (the inbox) in the Agoda Partner Portal, or Guest relations → Messages in Expedia Partner Central.":
    "Tin nhắn của khách: mở Tin nhắn trong extranet Booking.com, Tin nhắn của khách (hộp thư) trong Agoda Partner Portal, hoặc Tương tác cùng khách → Tin nhắn trong Expedia Partner Central.",
  "WhatsApp: open web.whatsapp.com and click a guest's chat.": "WhatsApp: mở web.whatsapp.com và bấm vào cuộc trò chuyện của khách.",
  "Freshdesk email: open a ticket in Freshdesk.": "Email Freshdesk: mở một ticket trong Freshdesk.",
  "Go to Google reviews": "Mở đánh giá Google",
  "Draft reply": "Soạn trả lời",
  "Drafts a reply to the conversation open on the page, from your hotel guideline.":
    "Soạn trả lời cho cuộc trò chuyện đang mở trên trang, dựa trên thông tin khách sạn.",
  "Find & draft": "Tìm và soạn",
  "Fill this page": "Điền trang này",
  "Next page with drafts →": "Trang tiếp theo có bản nháp →",
  "✕ Clear draft": "✕ Xoá bản nháp",
  "✕ Clear all": "✕ Xoá tất cả",
  "Remove every review and draft of this site from the panel. Nothing on the page is changed.":
    "Xoá mọi đánh giá và bản nháp của trang này khỏi bảng. Không có gì trên trang bị thay đổi.",
  "Remove this draft, its to-do list and the note from the panel. The reply box on the page is not changed.":
    "Xoá bản nháp, danh sách việc cần làm và ghi chú khỏi bảng này. Ô trả lời trên trang không bị thay đổi.",
  "Not right? Say what the reply should say, then Redraft (optional)": "Chưa đúng? Ghi điều cần sửa rồi bấm Soạn lại (không bắt buộc)",
  "e.g. shorter; say the pick-up costs 400,000 VND; offer late check-out until 14:00":
    "ví dụ: ngắn hơn; nói đón sân bay giá 400.000 VND; cho trả phòng muộn đến 14:00",
  Redraft: "Soạn lại",
  "To do before sending": "Việc cần làm trước khi gửi",
  "Fill reply box": "Điền vào ô trả lời",
  "Train Bot": "Dạy Bot",
  "Save this question and reply so future drafts answer the same way": "Lưu câu hỏi và câu trả lời này để các bản nháp sau trả lời giống vậy",
  "Your name (optional)": "Tên của bạn (không bắt buộc)",
  "Train Bot: if this reply is a good answer, press it after any edits. Every computer's drafts will then answer similar questions the same way. Personal details are removed first.":
    "Dạy Bot: nếu câu trả lời này tốt, bấm nút sau khi đã sửa xong. Từ đó bản nháp trên mọi máy sẽ trả lời các câu hỏi tương tự giống vậy. Thông tin cá nhân được xoá trước khi lưu.",
  Translate: "Dịch",
  "Translate: any language → Vietnamese": "Dịch: mọi ngôn ngữ → tiếng Việt",
  "Paste any text, in any language, to get it in Vietnamese": "Dán nội dung bất kỳ, bằng bất kỳ ngôn ngữ nào, để dịch sang tiếng Việt",
  Clear: "Xoá",
  Copy: "Sao chép",
  "Draft reply": "Soạn trả lời",
  "Also draft a reply to the guest": "Soạn luôn câu trả lời cho khách",
  "Reply to the guest": "Câu trả lời cho khách",
  "Copy reply": "Sao chép câu trả lời",
  "In Vietnamese:": "Nghĩa tiếng Việt:",
  "No unanswered reviews with text in this period.": "Không có đánh giá chưa trả lời nào có nội dung trong khoảng thời gian này.",
};

// Messages that come from the review pages, DeepSeek and Supabase (written in English there).
const MESSAGES = [
  [/^Showing reviews without replies…$/, "Đang lọc đánh giá chưa trả lời…"],
  [/^Setting the list to unanswered, newest first…$/, "Đang chuyển danh sách sang chưa trả lời, mới nhất trước…"],
  [/^Reading page (\d+): (.*)…$/, "Đang đọc trang $1: $2…"],
  [/^Reading page (\d+) \((.*)\)$/, "Đang đọc trang $1 ($2)"],
  [/^Reading page (\d+)…$/, "Đang đọc trang $1…"],
  [/^Reading reviews \((\d+) loaded\)…$/, "Đang đọc đánh giá (đã tải $1)…"],
  [/Open a conversation first: click a guest (on the left|in the list)\./, "Hãy mở một cuộc trò chuyện trước: bấm vào tên khách trong danh sách."],
  [/Open the conversation first\./, "Hãy mở cuộc trò chuyện trước."],
  [/The guest hasn't written anything in this conversation yet\./, "Khách chưa viết gì trong cuộc trò chuyện này."],
  [/Open a chat first: click a guest on the left\./, "Hãy mở một cuộc trò chuyện trước: bấm vào tên khách ở bên trái."],
  [/The guest hasn't written anything in this chat yet \(or the messages are not loaded: scroll up in the chat a little\)\./, "Khách chưa viết gì trong cuộc trò chuyện này (hoặc tin nhắn chưa tải: hãy cuộn lên một chút)."],
  [/Open the chat first\./, "Hãy mở cuộc trò chuyện trước."],
  [/WhatsApp did not take the text\. Click in the message box and try again\./, "WhatsApp không nhận nội dung. Bấm vào ô tin nhắn rồi thử lại."],
  [/A Note or Forward box is open: close it \(Cancel\), then press “Fill reply box” again\./, "Đang mở ô Ghi chú (Note) hoặc Chuyển tiếp (Forward): hãy đóng nó (Cancel), rồi bấm “Điền vào ô trả lời” lần nữa."],
  [/Open a ticket first: click a ticket in the list\./, "Hãy mở một ticket trước: bấm vào một ticket trong danh sách."],
  [/The guest hasn't written in this ticket yet\./, "Khách chưa viết gì trong ticket này."],
  [/Freshdesk's Reply button was not found\. Reload the page and try again\./, "Không tìm thấy nút Reply của Freshdesk. Hãy tải lại trang rồi thử lại."],
  [/The reply box did not open\. Click Reply, then press “Fill reply box” again\./, "Ô trả lời không mở. Bấm Reply, rồi bấm “Điền vào ô trả lời” lần nữa."],
  [/Freshdesk did not take the text\. Click Reply, then press “Fill reply box” again\./, "Freshdesk không nhận nội dung. Bấm Reply, rồi bấm “Điền vào ô trả lời” lần nữa."],
  [/This conversation has no messages to answer yet\./, "Cuộc trò chuyện này chưa có tin nhắn nào cần trả lời."],
  [/Expedia doesn't allow replies in this conversation\.(?: It says: (.*))?/, (_, why) => `Expedia không cho trả lời trong cuộc trò chuyện này.${why ? ` Trang ghi: ${why}` : ""}`],
  [/If Send is still greyed out, click once in the message box\./, "Nếu nút Gửi vẫn mờ, hãy bấm một lần vào ô tin nhắn."],
  [/A reply is open with text in it: submit it or clear it first\./, "Đang có một câu trả lời mở chứa chữ: hãy gửi hoặc xoá nó trước."],
  [/A review is open with a reply in it: submit it or clear it first\./, "Đang có một đánh giá mở với câu trả lời: hãy gửi hoặc xoá nó trước."],
  [/The review pop-up did not open\. Reload the page and try again\./, "Cửa sổ đánh giá không mở. Hãy tải lại trang rồi thử lại."],
  [/The Respond sheet did not open\. Reload the page and try again\./, "Khung phản hồi không mở. Hãy tải lại trang rồi thử lại."],
  [/The review did not open\. Reload the page and try again\./, "Đánh giá không mở. Hãy tải lại trang rồi thử lại."],
  [/The page did not answer\. Reload it and try again\./, "Trang không phản hồi. Hãy tải lại trang rồi thử lại."],
  [/Not set up yet: ask your manager to add the DeepSeek key\./, "Chưa được cài đặt: nhờ quản lý thêm khoá DeepSeek."],
  [/DeepSeek refused the API key \(401\)\. Ask your manager to check it in Settings\./, "DeepSeek từ chối khoá API (401). Nhờ quản lý kiểm tra trong Cài đặt."],
  [/DeepSeek says the account has no balance left \(402\)\./, "DeepSeek báo tài khoản đã hết tiền (402)."],
  [/DeepSeek error (\d+):/, "Lỗi DeepSeek $1:"],
  [/DeepSeek returned an empty reply\./, "DeepSeek trả về câu trả lời trống."],
  [/There is no guest message to learn from in this conversation\./, "Cuộc trò chuyện này không có tin nhắn nào của khách để Bot học."],
  [/DeepSeek did not return the example in the expected form\. Try Train Bot again\./, "DeepSeek không trả về ví dụ đúng dạng. Hãy bấm Dạy Bot lại."],
  [/DeepSeek returned an empty example\. Try Train Bot again\./, "DeepSeek trả về ví dụ trống. Hãy bấm Dạy Bot lại."],
  [/The Supabase URL in Settings should look like (\S+)/, "Địa chỉ Supabase trong Cài đặt phải có dạng $1"],
  [
    /Supabase refused to (read the examples|save the example) \((\d+)\)\. Ask your manager to check the Supabase key in Settings and that the message_examples table was set up\./,
    (_, what, code) =>
      `Supabase từ chối ${what === "read the examples" ? "đọc các ví dụ" : "lưu ví dụ"} (${code}). Nhờ quản lý kiểm tra khoá Supabase trong Cài đặt và bảng message_examples đã được tạo chưa.`,
  ],
  [/Supabase has no message_examples table yet: run supabase\/message-examples\.sql first\./, "Supabase chưa có bảng message_examples: hãy chạy supabase/message-examples.sql trước."],
  [/Supabase error (\d+) while trying to (read the examples|save the example):/, (_, code, what) => `Lỗi Supabase ${code} khi ${what === "read the examples" ? "đọc các ví dụ" : "lưu ví dụ"}:`],
  [/Train Bot is not set up yet: ask your manager to add the configuration\./, "Dạy Bot chưa được cài đặt: nhờ quản lý thêm cấu hình."],
  [/Failed to fetch/, "Không kết nối được (kiểm tra mạng)"],
  [/\bthe end of the list\b/, "cuối danh sách"],
];

let lang = "en";
export const getLang = () => lang;
export const setLang = (value) => (lang = value === "vi" ? "vi" : "en");
// The language to start with on a computer that hasn't chosen one: Chrome's own.
export const defaultLang = () => (/^vi\b/i.test(chrome.i18n?.getUILanguage?.() || navigator.language || "") ? "vi" : "en");

// Picks the wording for the current language.
export const L = (en, vi) => (lang === "vi" ? vi : en);

// A message from a page, DeepSeek or Supabase, in the current language.
export function tr(message) {
  if (lang !== "vi" || !message) return message;
  let out = String(message);
  for (const [pattern, replacement] of MESSAGES) out = out.replace(pattern, replacement);
  return out;
}

// Puts the panel's fixed text (text, placeholders, tooltips) in the current language. The English
// wording is remembered on first use, so switching back works.
const original = new WeakMap();
export function translatePage(root = document.body) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    if (node.parentElement?.closest("script, style, textarea, select, #list, #status, #todo, #goToLinks, #msgGuest, #msgMeta, #msgCount, #trStatus, #trTodo, #trReplyLang")) continue;
    if (!original.has(node)) {
      const en = node.textContent.trim();
      if (!PAGE_TEXT[en]) continue;
      original.set(node, node.textContent);
    }
    const en = original.get(node);
    node.textContent = lang === "vi" ? en.replace(en.trim(), PAGE_TEXT[en.trim()]) : en;
  }
  for (const el of root.querySelectorAll("[placeholder], [title]")) {
    for (const attr of ["placeholder", "title"]) {
      if (!el.hasAttribute(attr)) continue;
      const key = `data-en-${attr}`;
      if (!el.hasAttribute(key)) {
        if (!PAGE_TEXT[el.getAttribute(attr)]) continue;
        el.setAttribute(key, el.getAttribute(attr));
      }
      const en = el.getAttribute(key);
      el.setAttribute(attr, lang === "vi" ? PAGE_TEXT[en] : en);
    }
  }
  document.documentElement.lang = lang;
}
