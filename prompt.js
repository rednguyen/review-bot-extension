// Builds the DeepSeek request for one review and calls the API.

export const DEFAULT_SETTINGS = {
  apiKey: "",
  model: "deepseek-chat",
  hotelName: "Laluna Hoi An Riverside Hotel & Spa",
  hotelPlace: "Hoi An, Vietnam",
  greeting: "Dear {name},",
  signature: "Best regards",
  months: 2,
  googleBusiness: "Laluna Hoi An Riverside",
};

// The reply languages Agoda's "Reply language" picker offers, as it names them.
export const AGODA_LANGUAGES = ["English", "Français", "Deutsch", "Italiano", "Español", "日本語", "繁體中文 (香港)", "简体中文", "한국어", "Ελληνικά", "Русский", "Português (PT)", "Nederlands", "繁體中文 (台灣)", "ภาษาไทย", "Bahasa Malaysia", "Tiếng Việt", "Svenska", "Bahasa Indonesia", "Język polski", "Norsk", "Dansk", "Suomi", "Čeština", "Türkçe", "Català", "Magyar", "Български език", "Slovenski jezik", "العربية", "Português (BR)"];

const platformOf = (review) => review.platform || (review.scale === 5 ? "google" : "booking");
const PLATFORM_NAMES = { booking: "Booking.com", google: "Google", agoda: "Agoda", tripadvisor: "Tripadvisor" };

function systemPrompt(s, review) {
  const platform = platformOf(review);
  const lang =
    review.lang ||
    (platform === "google" ? "the language of the guest's own review text (not Google's English translation)" : "");
  const agoda =
    platform === "agoda"
      ? `\n- Start your answer with one line "LANGUAGE: <name>", naming the language you wrote the reply in, exactly as in this list: ${AGODA_LANGUAGES.join(", ")}. If the guest's language is not in the list, write in English. Then the reply on the next lines.`
      : "";
  return `You write replies to guest reviews on ${PLATFORM_NAMES[platform]} for ${s.hotelName} in ${s.hotelPlace}, on behalf of its Guest Relations Team.

Rules:
- Write the reply in ${lang || "the language the guest wrote the review in"}.
- Warm and personal: mention the specific things the guest wrote about. Do not sound like a template.
- If the guest names staff members, thank each of them by name.
- If the score is low or the guest mentions any problem, apologise sincerely for each specific issue, without excuses or arguing, and say the feedback has been shared with the team. Words like "nothing" in the disliked part are not complaints.
- Do not invent facts about the hotel or the stay, and do not promise refunds, compensation or specific changes.
- No email addresses, phone numbers, links, prices or reservation numbers.
- 50 to 120 words. Plain text, no markdown, no emojis.
- Do not greet the guest ("Dear …") and do not sign off or add a signature: both are added afterwards.
- Reply with the reply text only.${agoda}`;
}

function userPrompt(r) {
  return [
    `Guest: ${r.guest}${r.country ? (r.country.length <= 3 ? ` (country code ${r.country})` : ` (from ${r.country})`) : ""}`,
    r.platform === "tripadvisor" ? `Rating: ${r.score} out of 5 bubbles` : r.scale === 5 ? `Rating: ${r.score} out of 5 stars` : `Overall score: ${r.score}/10`,
    r.scores?.length ? `Category scores: ${r.scores.join(", ")}` : "",
    r.title ? `Title: ${r.title}` : "",
    r.scale === 5 ? `Review: ${r.liked}` : r.liked ? `Liked: ${r.liked}` : "",
    r.translation ? `Google's English translation: ${r.translation}` : "",
    r.disliked ? `Disliked: ${r.disliked}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function draftReply(review, settings) {
  if (!settings.apiKey) throw new Error("Not set up yet: ask your manager to add the DeepSeek key.");
  const res = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.apiKey}` },
    body: JSON.stringify({
      model: settings.model || DEFAULT_SETTINGS.model,
      temperature: 0.7,
      max_tokens: 700,
      messages: [
        { role: "system", content: systemPrompt(settings, review) },
        { role: "user", content: userPrompt(review) },
      ],
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    if (res.status === 401) throw new Error("DeepSeek refused the API key (401). Ask your manager to check it in Settings.");
    if (res.status === 402) throw new Error("DeepSeek says the account has no balance left (402).");
    throw new Error(`DeepSeek error ${res.status}: ${detail.slice(0, 200)}`);
  }
  const data = await res.json();
  const body = data.choices?.[0]?.message?.content?.trim();
  if (!body) throw new Error("DeepSeek returned an empty reply.");
  // Agoda: the first line names the reply language for its "Reply language" picker.
  let replyLang = "";
  let reply = body;
  const named = body.match(/^\s*LANGUAGE:\s*(.+?)\s*\n([\s\S]*)$/i);
  if (named) {
    replyLang = AGODA_LANGUAGES.find((l) => l.toLowerCase() === named[1].trim().toLowerCase()) || "";
    reply = named[2].trim();
  }
  const greeting = (settings.greeting || DEFAULT_SETTINGS.greeting).replace("{name}", greetingName(review));
  return { text: [greeting, reply, settings.signature].map((part) => (part || "").trim()).filter(Boolean).join("\n\n"), replyLang };
}

// "anna" → "Anna", "John Smith" → "John", "Maria K" → "Maria"; no name → "Guest".
// Tripadvisor shows usernames, not names: "happytraveller" stays as written, and a username
// with digits in it ("Explorer12345678") becomes "Guest".
export function greetingName(review) {
  if (platformOf(review) !== "tripadvisor") return firstName(review.guest);
  const user = (review.guest || "").trim();
  return !user || /\d/.test(user) ? "Guest" : user;
}

export function firstName(guest) {
  const first = (guest || "").trim().split(/\s+/)[0] || "";
  return first ? first.charAt(0).toLocaleUpperCase() + first.slice(1) : "Guest";
}
