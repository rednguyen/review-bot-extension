# Laluna Assistant (Chrome extension)

Drafts replies to unanswered guest reviews with DeepSeek. You read and edit each draft, then press
**Send** (Booking.com), **Post reply** (Google), **Submit reply** (Agoda) or **Submit** (Tripadvisor,
Expedia) on the site yourself:
the extension never sends anything.

Supported: **Booking.com extranet** (Guest Reviews page), **Google Business Profile Manager**
(business.google.com/reviews), **Agoda Partner Portal** (Guest reviews), **Tripadvisor for
Business** (Reviews) and **Expedia Partner Central** (Post-stay review). Guest messages: Booking.com,
Agoda and Expedia.

## Install (once)

1. Chrome → `chrome://extensions` → turn on **Developer mode** (top right).
2. **Load unpacked** → pick this folder (`review-bot-extension`).
3. Pin it: puzzle-piece icon → pin **Laluna Assistant**.
4. Click the icon → the side panel opens → **Settings** → paste your DeepSeek API key
   (from platform.deepseek.com → API keys), choose a **manager PIN** (4+ digits) → **Save & lock**.

### Settings are locked (for staff computers)

- After the first save, **Settings** asks for the manager PIN. Staff only see Find & draft,
  Fill this page and the drafts.
- The saved key is never shown again, not even after unlocking: leave the key field empty to keep
  it, or paste a new one to replace it. Leave the PIN fields empty to keep the PIN.
- Wrong PINs make it wait longer before the next try. The PIN is stored only as a salted hash.
- Forgot the PIN: `chrome://extensions` → **Remove** the extension → **Load unpacked** again,
  then set it up afresh (this also clears saved drafts).
- This hides the key from staff; it does not make it impossible to extract for someone who knows
  Chrome's developer tools. Keep only a small balance on the DeepSeek account.
- The key stays in this Chrome profile and is sent only to `api.deepseek.com`.

After changing the code: `chrome://extensions` → the extension's reload button, then reload the
reviews tab.

## English or Vietnamese pages

Every page works whether the site shows it in English or in Vietnamese (a Vietnamese Chrome often
gets Vietnamese pages). Nothing to set: the extension recognises both. Tripadvisor's Vietnamese site
is a separate address, tripadvisor.com.vn, with its own sign-in; it works there too.

The side panel can be in English or Vietnamese: the picker at the top (next to Settings). It starts in
Chrome's language and remembers the choice on that computer; anyone can change it, no PIN needed.
Replies to guests are not affected: they are always written in the guest's language. In Vietnamese
the panel names the page's buttons both ways, e.g. “Submit” (“Gửi”).

## Use: Booking.com

1. In the extranet go to **Guest Reviews → Guest Reviews**. On any other page the panel says so
   (and, inside the extranet, offers a **Go to Guest Reviews** button).
2. Click the extension icon → **Find & draft**. It switches the list to unanswered, newest first
   (10 a page: at 30 a page Booking.com's page 2 comes back empty), walks the pages back to the
   look-back period (2 months by default), and keeps reviews
   that still have a **Reply** button and have text. Score-only reviews are skipped. For each one it
   reads the language Booking.com asks for (from the reply box) and asks DeepSeek for a draft.
3. Read and edit the drafts in the panel (**Redraft** asks again). Drafts are saved, so closing the
   panel or changing page doesn't lose them.
4. **Fill this page** opens the reply boxes on the page you're looking at and puts the drafts in.
   Check each one and press **Send** on the page.
5. **Next page with drafts →** moves forward to the next page that still has drafts and fills them
   there (it finds them by review, so new reviews pushing them down a page don't matter). Past the
   look-back period or the last page it starts again from page 1; if nothing else is waiting it says
   so. Unsent text in the boxes of the page you leave is lost, so post first.
6. Next **Find & draft** drops reviews you've answered since.

## Use: Google

1. Open **business.google.com/reviews** (Business Profile Manager → Reviews) with a Google account
   that manages the hotel. The panel's **Go to Google reviews** button opens it.
2. **Find & draft** goes back to page 1 (sorted by date), walks the pages back to the look-back
   period and keeps reviews of the business named in Settings ("Google business name", default
   "Laluna Hoi An Riverside": the account also manages other businesses) that have a **Reply**
   button and text. Rating-only reviews are skipped. Dates are Google's "3 days ago" / "a month ago"
   (a month counts as 30 days).
3. For translated reviews the panel shows the guest's own words with Google's translation below;
   the reply is written in the guest's own language.
4. **Fill this page**, check each box, press **Post reply** on the page. **Next page with drafts →**
   works as on Booking.com (Google shows "51–60 of many" instead of page numbers).

## Use: Agoda

1. In the Partner Portal (portal.agoda.com, formerly YCS) go to **Property → Guest reviews**
   (inside the Partner Portal the panel offers **Go to Agoda Guest reviews**).
2. **Find & draft** switches the list to **Without replies**, opens each review in turn to read its
   date ("Reviewed December 23, 2026", only shown in the pop-up), and stops at the first one older
   than the look-back period (the list is newest first). DeepSeek also names the language it wrote
   in, for Agoda's **Reply language** picker.
3. Agoda replies in a pop-up, one review at a time, so the button is **Fill draft** (one review per press): it opens
   the next drafted review, sets the reply language, and fills the box. Press **Submit reply**, then
   **Fill draft** again. If a pop-up is open with text in it, it asks you to submit or close
   it first.
4. **Next page with drafts →** goes no further than the last page that had drafts (the
   "Without replies" list goes back years).
5. Agoda's Reply filter also has **Rejected replies** (replies Agoda's moderators turned down);
   those are not drafted yet.

## Use: Tripadvisor

1. In Tripadvisor for Business (Management Center) open **Reviews** → **All reviews**
   (www.tripadvisor.com/reviews?locationId=…). On other Tripadvisor owner pages the panel offers
   **Go to Tripadvisor reviews**.
2. **Find & draft** reads the list from page 1 (newest first, 30 to a page) until reviews get
   older than the look-back period. A review counts as answered when it shows **Response
   published** (or pending). Each unanswered one is opened to read its full text and category
   bubbles. Tripadvisor has no review ID on the page, so a review is known by username + date.
3. Tripadvisor opens one review at a time with its reply box under it, so the button is **Fill draft** (one review per press): it opens the next drafted review and fills the box. Press **Submit**, then **Fill draft** again. Opening another review closes the open one, so if a reply box has text in it,
   the extension asks you to submit or clear it first.
4. DeepSeek replies in the language the guest wrote in.
5. Greeting: Tripadvisor shows usernames, not names. A plain username stays as written
   ("Dear happytraveller,"); one with digits in it ("Explorer12345678") becomes "Dear Guest,".

## Use: Expedia

1. In Expedia Partner Central open **Guest relations → Post-stay review**
   (apps.expediapartnercentral.com/supply/reviews/post-stay-reviews). Keep the **Need response**
   filter on: it lists the reviews Expedia wants answered. On other Partner Central pages the panel
   offers **Go to Expedia Reviews** and **Go to Expedia Messages**.
2. **Find & draft** reads the unanswered reviews (those with a **Respond** button) from the look-back
   period, loading more as it scrolls, and drafts a reply to each. The list shows the site the review
   came from (Expedia, Hotels…).
3. Expedia answers one review at a time in a **Respond** sheet, so the button is **Fill draft**: it
   opens the next drafted review's sheet, puts the hotel name from Settings in **Your name** (if
   empty) and fills **Leave your comments**. Tick **I have not
   included any of the traveler's personal information** yourself (the extension never ticks it),
   check the text and press **Submit**. Then **Fill draft** again.
4. **No names:** Expedia rejects replies that include the traveller's name or initials. Expedia
   replies therefore always open with "Dear Valued Guest," (from the Settings greeting), DeepSeek is
   not given the guest's name and is told not to name anyone travelling with them, nor to invite
   the guest to book direct.

## Use: guest messages (Booking.com, Agoda and Expedia)

1. Booking.com: in the extranet open **Messages** (the inbox; "Unanswered messages" in the sort
   list shows the ones waiting). Agoda: in the Partner Portal click the messages icon at the top
   (**Guest messages**, …/app/hermes/inbox/…; the **Unread** filter shows new ones). Expedia: in
   Partner Central open **Guest relations → Messages**. Click a guest's conversation.
2. In the panel (it shows **Booking.com messages**, **Agoda messages** or **Expedia messages**) press **Draft reply**. It
   reads the open conversation (the latest 15 messages; the hotel's long automatic letters cut
   short; Agoda's notices and the guest's special requests marked as such), the booking details
   beside it (name, country, dates, room, guests, status, preferred language; not the price, the
   booking or property ID) and the **hotel guideline** from Settings, and asks DeepSeek for a reply.
3. The draft appears in the panel (not on the page yet), with a **To do before sending** list: what staff must actually do first, e.g. "Update airport pick-up:
   Dec 30, VN175, arrives 17:40". The reply is written as it should read once that is done.
4. Check or edit the draft in the panel, then press **Fill reply box**: it puts the text in the
   page's reply box, only if the box is empty (or still holds the panel's previous draft,
   unchanged), and refuses if a different conversation is open.
5. Do the to-do items, check the text, press **Send** on the page. The extension never sends.
6. **Redraft** writes a new draft in the panel; press **Fill reply box** again to use it. To steer
   it, type a short note in the box above the draft (**Not right? Say what the reply should say**) first ("shorter", "say the pick-up costs
   400,000 VND", "offer late check-out until 14:00"). DeepSeek gets the note and its previous draft;
   the note counts as the hotel's decision, so it can add facts or offers not in the guideline.
   The note is cleared when you draft for a different guest.
7. **✕ Clear draft** (top right of the draft) removes the draft, its to-do list and the note from the panel (the page's reply box
   is not touched).
8. Expedia: after **Fill reply box**, Expedia's **Send** button turns on a few seconds later, or as
   soon as you click in the message box. Some conversations can't be answered at all, for example
   bookings made on partner sites ("This reservation was made on a site that does not support
   messaging") or cancelled bookings; the extension then says so instead of drafting.

Rules DeepSeek follows (`prompt.js`): answer the guest's latest messages in their language; facts
about the hotel only from the guideline or what the hotel already wrote in the conversation,
otherwise "the team will check" plus a to-do; never promise refunds, free upgrades, discounts or
free cancellation; no links, emails or phone numbers unless they are in the guideline.

### Train Bot

When a reply is a good answer (after any edits in the panel), press **Train Bot**, optionally
with your name in the box beside it. DeepSeek first rewrites the guest's question and the reply
as a general example with no personal details (names, booking and flight numbers, the guest's
dates and times become [name], [flight], [date], [time]…), then it is saved to the Supabase
table `message_examples`. It counts at once: every later **Draft reply**, on every computer,
gets the newest 200 active examples and answers similar questions the same way. Where an example
and the guideline disagree, the guideline wins; between two examples, the newer one wins.

Set-up (once):

1. In the Zalo bot's Supabase project: **SQL Editor → New query**, paste
   [supabase/message-examples.sql](supabase/message-examples.sql), **Run**. It creates the table
   and lets the publishable key only add examples and read active ones. Its last query lists
   any other table the publishable key could reach; it should return no rows.
2. **Project Settings → API Keys**: copy the project URL and the **publishable** key (never the
   secret key) into the extension's Settings (Supabase URL / Supabase publishable key) on each
   computer, then **Save & lock**.

To fix a bad example: Supabase **Table Editor → message_examples**, edit the text or untick
`active` (the bot then ignores it). The extension cannot change or delete examples.

**The hotel guideline** is a text box in Settings (behind the PIN): check-in/out times, airport
transfers and prices, breakfast, spa, tours, policies. Without it, drafts can't answer questions
about the hotel. It is stored per computer, like the other settings.

Each site keeps its own list of drafts; the panel shows the list of the site you're on.

## Use: WhatsApp

1. Open **web.whatsapp.com** in Chrome, signed in with the hotel's WhatsApp (scan the QR code with the hotel phone once).
2. Click a guest's chat. The panel shows **WhatsApp messages**.
3. Press **Draft reply**, check the draft (Redraft with a note if needed), then **Fill reply box**.
4. Check the text in WhatsApp and press Send yourself.

The extension only reads the open chat and fills the message box: it never presses Enter or Send, because
WhatsApp can ban numbers that send automatically. WhatsApp has no booking details, so the draft only knows what
is in the chat. If the guest's older messages are missing, scroll up in the chat a little and draft again.
WhatsApp Web changes its page now and then; if drafting stops finding the chat, `content-whatsapp.js` needs updating.

## Use: Freshdesk email

1. Open the hotel's Freshdesk in Chrome, signed in, and click a ticket. The panel shows **Freshdesk email**.
2. Press **Draft reply**, check the draft (Redraft with a note if needed), then **Fill reply box**.
3. The extension opens Freshdesk's **Reply** box and puts the draft in place of the template's "Hi …," line.
   Freshdesk's own closing lines and your signature stay below it, so the draft has no sign-off of its own.
4. Check the email in Freshdesk and press Send yourself.

The extension reads the ticket's emails (it opens the folded older ones; private notes are left out) and fills
the reply box: it never clicks Send. If the reply box already has your own text in it, it is left alone: clear
it first. Freshdesk often shows only the first part of the guest's email address as their name; then the bot
looks for the name in the emails. If drafting stops working after a Freshdesk update, `content-freshdesk.js`
needs updating.

## Translate

The **Translate** box at the top of the panel (**Dịch** in Vietnamese) works on any page. Press it to open it, paste any text in any language, and press **Translate** (or Ctrl+Enter) to get it in Vietnamese. Then use **Copy** to take the result. DeepSeek does the translation with the same key, so nobody needs Google Translate. Nothing is put on the page.

With **Also draft a reply to the guest** ticked (**Soạn luôn câu trả lời cho khách**, ticked by default), the translation also comes with a drafted reply in the guest's own language (French in, French out), greeting and sign-off included; the panel shows which language it found. Ask for another language in the Redraft note if needed. This is for messages from WhatsApp, Zalo or email. The reply uses the hotel guideline and the Train Bot examples, and comes with its **Vietnamese meaning** and a to-do list, so staff know what they are sending. If it isn't right, write what it should say (in Vietnamese is fine) and press **Redraft**. **Copy reply**, then paste it to the guest and send it yourself. Untick the box to only translate.

## How replies are written

`prompt.js`: warm and personal, thanks staff the guest names,
apologises for each problem mentioned (no excuses, no promised refunds or changes), no contact
details or links, 50–120 words, in the language Booking.com asks for (Google: the language the
guest wrote in; Agoda, Tripadvisor and Expedia too). The
greeting and sign-off from Settings are added around DeepSeek's text, as written:

    Dear Anna,

    <DeepSeek's reply>

    Best regards

The greeting's `{name}` is the guest's first name with a capital letter ("John Smith" → "John";
no name → "Guest"; Tripadvisor: see above; Expedia reviews: always "Valued Guest"). Both stay as written in every language.

## Files

| File | What it does |
| --- | --- |
| `manifest.json` | Chrome Manifest V3; access to admin.booking.com, business.google.com, portal.agoda.com, www.tripadvisor.com, www.tripadvisor.com.vn, apps.expediapartnercentral.com, api.deepseek.com and *.supabase.co only |
| `background.js` | Opens the side panel when the icon is clicked |
| `sidepanel.html/css/js` | The panel: settings, Find & draft, the draft list, Fill this page |
| `prompt.js` | The DeepSeek prompt and API call |
| `i18n.js` | The panel's words in English and Vietnamese (the language picker) |
| `content-booking.js` | Injected into the Booking.com reviews page: reads review cards, walks the pages, fills reply boxes |
| `content-google.js` | The same for Google Business Profile Manager's reviews page |
| `content-agoda.js` | The same for Agoda Partner Portal's Guest reviews page (one pop-up at a time) |
| `content-booking-inbox.js` | Injected into the Booking.com Messages page: reads the open conversation and booking details, fills the reply box |
| `examples.js` | Train Bot: reads and adds examples in Supabase (`message_examples`) |
| `supabase/message-examples.sql` | One-time Supabase set-up for Train Bot |
| `content-agoda-inbox.js` | The same for the Agoda Partner Portal's Guest messages page |
| `content-tripadvisor.js` | The same for Tripadvisor's owner Reviews page (one review open at a time) |
| `content-expedia.js` | The same for Expedia Partner Central's Post-stay review page (one Respond sheet at a time) |
| `content-expedia-inbox.js` | The same for Expedia Partner Central's Messages (an open conversation) |
| `content-whatsapp.js` | The same for WhatsApp Web: reads the open chat and fills the message box (never sends) |
| `content-freshdesk.js` | The same for a Freshdesk ticket: reads the emails and fills the reply box (never sends) |

## Notes

- **✕ Clear all** (above the review list) removes every review and draft of that site from the panel, to start fresh. Nothing on the page changes.
- It relies on Booking.com's page layout (`.gr-review-card`, `data-test-id` markers, the Reply and
  Cancel buttons). If Booking.com changes the page, `content-booking.js` needs updating.
- Booking.com's "Without replies" filter also lists answered reviews, so the extension checks each
  card for a **Reply** button itself.
- Google's page uses scrambled class names, so `content-google.js` finds things by `data-review-id`,
  `jsname` markers, button labels (Reply, Edit, Post reply, Cancel, Next, Previous) and the five
  star icons. If Google changes the page, it needs updating.
- Agoda's page has `data-testid` markers (`review-card`, `booking-id`, `review-details-link`,
  `review-reply`, `review-submit-reply`…); if Agoda changes them, `content-agoda.js` needs updating.
- Tripadvisor's page has scrambled class names and no test markers: `content-tripadvisor.js` finds
  review cards by their "N of 5 bubbles" icon and date, and uses the labels **Review from**,
  **Response published**, **Submit**, **Next page** and the page-number buttons. If Tripadvisor
  changes the page, it needs updating.
- Booking.com's Messages page has `data-test-id` markers (`message-item-container`,
  `message-item-content`, `chat-form-textarea`…); the hotel's own messages carry the class
  `message__container--partner`. If Booking.com changes them, `content-booking-inbox.js` needs updating.
- Agoda's Guest messages page has `data-testid` markers (`inbox-message-cards-container`,
  `iris-chat-message`, `booking-details-…`, `inbox-conversation-send-message-text-area`) but no
  sender marker: the hotel's bubbles are told apart by sitting on the right, the guest's on the
  left. If Agoda changes the layout, `content-agoda-inbox.js` needs updating.
- Expedia's reviews page marks each review as `role="article"` with the guest's name, and the reply
  sheet as `role="dialog"` named **Respond** (comment box labelled **Leave your comments**). Its
  Messages page marks the guest's messages `message received` and the hotel's `message sent` /
  `template-sent`, with the reservation in `.booking-details`. If Expedia changes these,
  `content-expedia.js` or `content-expedia-inbox.js` needs updating.
- Guest messages (the conversation, guest name, dates, room), the hotel guideline and the Train Bot
  examples are sent to DeepSeek to write the draft. Examples are stored in Supabase without
  personal details.
- Review text (guest name, country, scores, comments) is sent to DeepSeek to write the draft.
- Booking.com has its own free **Generate Review** button beside each reply box.
