# Review Reply Drafter (Chrome extension)

Drafts replies to unanswered guest reviews with DeepSeek. You read and edit each draft, then press
**Send** (Booking.com), **Post reply** (Google), **Submit reply** (Agoda) or **Submit** (Tripadvisor)
on the site yourself:
the extension never sends anything.

Supported: **Booking.com extranet** (Guest Reviews page), **Google Business Profile Manager**
(business.google.com/reviews), **Agoda Partner Portal** (Guest reviews) and **Tripadvisor for
Business** (Reviews).

## Install (once)

1. Chrome → `chrome://extensions` → turn on **Developer mode** (top right).
2. **Load unpacked** → pick this folder (`review-bot-extension`).
3. Pin it: puzzle-piece icon → pin **Review Reply Drafter**.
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

Each site keeps its own list of drafts; the panel shows the list of the site you're on.

## How replies are written

`prompt.js`: warm and personal, thanks staff the guest names,
apologises for each problem mentioned (no excuses, no promised refunds or changes), no contact
details or links, 50–120 words, in the language Booking.com asks for (Google: the language the
guest wrote in; Agoda and Tripadvisor too). The
greeting and sign-off from Settings are added around DeepSeek's text, as written:

    Dear Anna,

    <DeepSeek's reply>

    Best regards

The greeting's `{name}` is the guest's first name with a capital letter ("John Smith" → "John";
no name → "Guest"; Tripadvisor: see above). Both stay as written in every language.

## Files

| File | What it does |
| --- | --- |
| `manifest.json` | Chrome Manifest V3; access to admin.booking.com, business.google.com, portal.agoda.com, www.tripadvisor.com and api.deepseek.com only |
| `background.js` | Opens the side panel when the icon is clicked |
| `sidepanel.html/css/js` | The panel: settings, Find & draft, the draft list, Fill this page |
| `prompt.js` | The DeepSeek prompt and API call |
| `content-booking.js` | Injected into the Booking.com reviews page: reads review cards, walks the pages, fills reply boxes |
| `content-google.js` | The same for Google Business Profile Manager's reviews page |
| `content-agoda.js` | The same for Agoda Partner Portal's Guest reviews page (one pop-up at a time) |
| `content-tripadvisor.js` | The same for Tripadvisor's owner Reviews page (one review open at a time) |

## Notes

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
- Review text (guest name, country, scores, comments) is sent to DeepSeek to write the draft.
- Booking.com has its own free **Generate Review** button beside each reply box.
