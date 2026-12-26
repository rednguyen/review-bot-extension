// Builds the DeepSeek requests (review replies and guest message replies) and calls the API.

export const DEFAULT_SETTINGS = {
  apiKey: "",
  model: "deepseek-chat",
  hotelName: "Laluna Hoi An Riverside Hotel & Spa",
  hotelPlace: "Hoi An, Vietnam",
  greeting: "Dear {name},",
  signature: "Best regards",
  months: 2,
  googleBusiness: "Laluna Hoi An Riverside",
  guideline: "",
  supabaseUrl: "",
  supabaseKey: "",
};

// The reply languages Agoda's "Reply language" picker offers, as it names them.
export const AGODA_LANGUAGES = ["English", "Français", "Deutsch", "Italiano", "Español", "日本語", "繁體中文 (香港)", "简体中文", "한국어", "Ελληνικά", "Русский", "Português (PT)", "Nederlands", "繁體中文 (台灣)", "ภาษาไทย", "Bahasa Malaysia", "Tiếng Việt", "Svenska", "Bahasa Indonesia", "Język polski", "Norsk", "Dansk", "Suomi", "Čeština", "Türkçe", "Català", "Magyar", "Български език", "Slovenski jezik", "العربية", "Português (BR)"];

const platformOf = (review) => review.platform || (review.scale === 5 ? "google" : "booking");
const PLATFORM_NAMES = { booking: "Booking.com", google: "Google", agoda: "Agoda", tripadvisor: "Tripadvisor", expedia: "Expedia" };

function systemPrompt(s, review) {
  const platform = platformOf(review);
  const lang =
    review.lang ||
    (platform === "google" ? "the language of the guest's own review text (not Google's English translation)" : "");
  const agoda =
    platform === "agoda"
      ? `\n- Start your answer with one line "LANGUAGE: <name>", naming the language you wrote the reply in, exactly as in this list: ${AGODA_LANGUAGES.join(", ")}. If the guest's language is not in the list, write in English. Then the reply on the next lines.`
      : "";
  // Expedia rejects replies that name the traveller.
  const expedia =
    platform === "expedia"
      ? `\n- Never write the guest's name, initials or the names of anyone travelling with them. Do not invite the guest to book directly with the hotel.`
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
- Reply with the reply text only.${agoda}${expedia}`;
}

function userPrompt(r) {
  return [
    `Guest: ${r.platform === "expedia" ? "(name withheld)" : r.guest}${r.country ? (r.country.length <= 3 ? ` (country code ${r.country})` : ` (from ${r.country})`) : ""}`,
    r.platform === "tripadvisor" ? `Rating: ${r.score} out of 5 bubbles` : r.scale === 5 ? `Rating: ${r.score} out of 5 stars` : `Overall score: ${r.score}/10`,
    r.scores?.length ? `Category scores: ${r.scores.join(", ")}` : "",
    r.brand ? `Posted on: ${r.brand}` : "",
    r.title ? `Title: ${r.title}` : "",
    r.scale === 5 || r.platform === "expedia" ? `Review: ${r.liked}` : r.liked ? `Liked: ${r.liked}` : "",
    r.translation ? `Google's English translation: ${r.translation}` : "",
    r.disliked ? `Disliked: ${r.disliked}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

async function callDeepSeek(settings, system, user, extra = {}) {
  if (!settings.apiKey) throw new Error("Not set up yet: ask your manager to add the DeepSeek key.");
  const res = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${settings.apiKey}` },
    body: JSON.stringify({
      model: settings.model || DEFAULT_SETTINGS.model,
      temperature: 0.7,
      max_tokens: 700,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      ...extra,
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
  return body;
}

const wrap = (settings, name, reply) =>
  [(settings.greeting || DEFAULT_SETTINGS.greeting).replace("{name}", name), reply, settings.signature]
    .map((part) => (part || "").trim())
    .filter(Boolean)
    .join("\n\n");

export async function draftReply(review, settings) {
  const body = await callDeepSeek(settings, systemPrompt(settings, review), userPrompt(review));
  // Agoda: the first line names the reply language for its "Reply language" picker.
  let replyLang = "";
  let reply = body;
  const named = body.match(/^\s*LANGUAGE:\s*(.+?)\s*\n([\s\S]*)$/i);
  if (named) {
    replyLang = AGODA_LANGUAGES.find((l) => l.toLowerCase() === named[1].trim().toLowerCase()) || "";
    reply = named[2].trim();
  }
  return { text: wrap(settings, greetingName(review), reply), replyLang };
}

// ---------- guest messages (Booking.com, Agoda and Expedia inboxes) ----------
function messageSystemPrompt(s, examples = [], platform = "Booking.com") {
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return `You are the front office team of ${s.hotelName} in ${s.hotelPlace}, answering a guest's messages on ${platform}. Today is ${today}.

Hotel guideline: the only source of facts about the hotel.
"""
${(s.guideline || "").trim() || "(no guideline provided)"}
"""
${
  examples.length
    ? `
Examples of replies the hotel team approved, newest first. When the guest asks something similar, answer the same way and use the same facts, filling in the guest's own details where an example has placeholders like [date] or [time]. If an example and the guideline disagree, follow the guideline; if two examples disagree, follow the newer one.
${examples.map((e, i) => `--- Example ${i + 1}\nGuest: ${e.question}\nHotel: ${e.answer}`).join("\n")}
---
`
    : ""
}
Rules:
- Answer the guest's latest message(s): those after the hotel's last reply. Use the earlier messages and the booking details only as context.
- Write in the language of the guest's latest message.
- Facts about the hotel (times, prices, services, policies, directions) come only from the guideline or from what the hotel already wrote in this conversation. If the answer is not there, do not guess: say the team will check and come back to the guest shortly, and add a to-do item for staff to find out.
- When the guest asks for something to be done or changed (airport pick-up, transfer, room, bed, late check-out, early check-in, booking change), write the reply as it should read once staff have done it (for example "We have updated your airport pick-up to 17:40 on 30 December"), and add a to-do item for each action. Repeat the key details (dates, times, flight numbers, number of people) so the guest can check them.
- Never promise anything that needs a manager's decision (refunds, free upgrades, discounts, free cancellation, compensation): say the team will check, and add a to-do item.
- Warm, polite and to the point: as long as the answer needs, usually 40 to 150 words. Plain text, no markdown, no emojis.
- Do not greet the guest ("Dear …") and do not sign off: both are added afterwards.
- No links, email addresses or phone numbers unless they are in the guideline.
- If the guest's latest message needs no answer (for example only "thank you"), write a short, warm acknowledgement.

Answer in JSON: {"reply": "<the message to the guest>", "todo": ["<short action for staff, in English>", ...]}. "todo" is an empty list when staff need to do nothing.`;
}

function messageUserPrompt(c, steer = {}) {
  let booking;
  if (c.info) booking = c.info.map(([k, v]) => `${k}: ${v}`); // Agoda: chosen by the page script
  else {
    const d = c.details || {};
    booking = ["Guest name", "Arrival", "Departure", "Total guests", "Preferred language"].filter((k) => d[k]).map((k) => `${k}: ${d[k]}`);
    const room = Object.keys(d).find((k) => /^\d+ rooms?$/.test(k));
    if (room) booking.push(`${room}: ${d[room]}`);
  }
  const who = (m) =>
    m.from === "guest" ? "Guest" : m.from === "notice" ? `${c.platform || "Booking site"} (notice or special request)` : m.automatic ? "Hotel (automatic message)" : "Hotel";
  const messages = c.messages.map((m) => `[${who(m)}${m.when ? `, ${m.when}` : ""}]\n${m.text}`);
  const parts = [`Booking details:\n${booking.join("\n")}`, `Conversation, oldest first:\n\n${messages.join("\n\n")}`];
  if (steer.instruction) {
    if (steer.previous) parts.push(`Your previous draft (staff wanted it changed):\n${steer.previous}`);
    parts.push(
      `Instruction from the hotel staff for this reply: ${steer.instruction}\nFollow it. It is the hotel's own decision, so it may add facts or offers that are not in the guideline, and it overrides the rules above where they conflict. Still write in the guest's language, with no greeting or sign-off.`,
    );
  }
  return parts.join("\n\n");
}

// Returns { text, todo, name } for the open conversation. name: the guest's name, found in the
// conversation by DeepSeek when the page shows none (a WhatsApp chat saved as a phone number).
// steer (Redraft): { instruction: what the staff want the reply to say, previous: the last draft }.
// examples: the "Train Bot" examples from Supabase.
export async function draftMessageReply(conversation, settings, steer = {}, examples = []) {
  let system = messageSystemPrompt(settings, examples, conversation.platform === "Freshdesk" ? "Freshdesk (email)" : conversation.platform);
  // Freshdesk: the reply template already ends with closing lines ("Should you have any
  // questions…", "We look forward to welcoming you…") and the agent's signature.
  if (conversation.signoffOnPage)
    system = system.replace(
      "- No links,",
      `- The email template already ends with closing lines (inviting further questions, looking forward to welcoming the guest) and the signature: do not write closing lines like these.\n- No links,`,
    );
  if (!conversation.guest)
    system = system.replace(
      'Answer in JSON: {"reply"',
      `Answer in JSON: {"name": "<the guest's full name if it appears in the conversation (the hotel greeted them by name, or they signed a message), otherwise empty>", "reply"`,
    );
  const body = await callDeepSeek(settings, system, messageUserPrompt(conversation, steer), {
    response_format: { type: "json_object" },
    max_tokens: 900,
  });
  let reply = body;
  let todo = [];
  let name = "";
  try {
    const parsed = JSON.parse(body.replace(/^```(?:json)?\s*|\s*```$/g, ""));
    reply = String(parsed.reply || "").trim();
    todo = Array.isArray(parsed.todo) ? parsed.todo.map(String).filter((t) => t.trim()) : [];
    if (!conversation.guest) name = String(parsed.name || "").trim().slice(0, 80);
  } catch {
    // Not JSON after all: use the whole answer as the reply.
  }
  if (!reply) throw new Error("DeepSeek returned an empty reply.");
  const signoff = conversation.signoffOnPage ? { ...settings, signature: "" } : settings;
  return { text: wrap(signoff, firstName(conversation.guest || name), reply), todo, name };
}

// "anna" → "Anna", "John Smith" → "John", "Maria K" → "Maria"; no name → "Guest".
// Tripadvisor shows usernames, not names: "happytraveller" stays as written, and a username
// with digits in it ("Explorer12345678") becomes "Guest".
export function greetingName(review) {
  // Expedia rejects replies with the traveller's name in them.
  if (platformOf(review) === "expedia") return "Valued Guest";
  if (platformOf(review) !== "tripadvisor") return firstName(review.guest);
  const user = (review.guest || "").trim();
  return !user || /\d/.test(user) ? "Guest" : user;
}

export function firstName(guest) {
  const first = (guest || "").trim().split(/\s+/)[0] || "";
  return first ? first.charAt(0).toLocaleUpperCase() + first.slice(1) : "Guest";
}

// "Train Bot": turns the guest's latest message(s) and the reply staff approved into a general
// example with no personal details, ready to be saved for later drafts. Returns { question, answer }.
export async function generalizeExample(conversation, reply, settings) {
  const lastHotel = conversation.messages.map((m) => m.from).lastIndexOf("hotel");
  const asked = conversation.messages.slice(lastHotel + 1).filter((m) => m.from === "guest");
  const question = (asked.length ? asked : conversation.messages.filter((m) => m.from === "guest").slice(-1)).map((m) => m.text).join("\n\n");
  if (!question.trim()) throw new Error("There is no guest message to learn from in this conversation.");
  const system = `You turn one guest question and the hotel's approved reply into a reusable example for ${settings.hotelName}.

Rules:
- "question": what the guest asked or requested, in one or two short sentences of plain English, in general terms.
- "answer": the hotel's reply, in English, without the greeting ("Dear …") and the sign-off. Keep its wording, tone and every fact about the hotel (prices, opening hours, services, policies, distances).
- Remove everything personal from both: the names of the guest and their companions, booking or reservation numbers, flight numbers, room numbers, phone numbers, emails, and the guest's own dates and times. Replace them with placeholders such as [name], [date], [time], [flight], [number of guests].
- Do not add anything that is not in the reply.

Answer in JSON: {"question": "…", "answer": "…"}`;
  const user = `Guest's message:\n${question}\n\nHotel's approved reply:\n${reply}`;
  const body = await callDeepSeek(settings, system, user, { response_format: { type: "json_object" }, temperature: 0.2, max_tokens: 900 });
  let parsed;
  try {
    parsed = JSON.parse(body.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new Error("DeepSeek did not return the example in the expected form. Try Train Bot again.");
  }
  const out = { question: String(parsed.question || "").trim(), answer: String(parsed.answer || "").trim() };
  if (!out.question || !out.answer) throw new Error("DeepSeek returned an empty example. Try Train Bot again.");
  return out;
}

// "Translate" box in the panel: any text into Vietnamese, for the staff's own use.
export async function translateText(text, settings, target = "Vietnamese") {
  const system = `You are a translator for the staff of ${settings.hotelName || DEFAULT_SETTINGS.hotelName}. Translate the user's text into ${target}.

Rules:
- Reply with the translation only: no notes, no quotes, no explanations.
- Keep the meaning, tone and line breaks. Keep names, numbers, prices, dates, times, booking numbers, emails and links exactly as written.
- If part of the text is already in ${target}, keep that part as it is.`;
  return callDeepSeek(settings, system, text, { temperature: 0.2, max_tokens: 3000 });
}

// "Translate" box: a reply to a guest message staff pasted (WhatsApp, Zalo, email…), in the guest's
// language, with its Vietnamese meaning for staff. Returns { text, vietnamese, todo }.
// instruction: what staff want the reply to say (optional); previous: the last draft, for Redraft.
export async function draftPastedReply(pasted, settings, { instruction = "", previous = "" } = {}, examples = []) {
  const greeting = (settings.greeting || DEFAULT_SETTINGS.greeting).trim();
  const signature = (settings.signature || "").trim();
  const system = messageSystemPrompt(settings, examples, "WhatsApp, Zalo or email (staff pasted the guest's message)")
    .replace(
      "- Write in the language of the guest's latest message.",
      "- Write in the language of the guest's latest message, whatever it is (French, Korean, Chinese, Vietnamese…), even though the guideline and the examples are in English: translate their facts. Only write in English if the guest wrote in English.",
    )
    .replace(
      /Answer in JSON:[^\n]*$/,
      `Answer in JSON:
{"language": "<the language of the guest's message, in English, e.g. French>",
 "language_vi": "<the same language name in Vietnamese, e.g. tiếng Pháp>",
 "greeting": "<the hotel's greeting \"${greeting}\" in the guest's language, with the guest's first name if the pasted text shows it (for example in a signature), otherwise the polite way to say \"Dear Guest,\" in that language>",
 "signoff": "<the hotel's sign-off ${JSON.stringify(signature)} in the guest's language, keeping names exactly as written and the same line breaks${signature ? "" : "; empty"}>",
 "reply": "<the message to the guest, without greeting and sign-off>",
 "vietnamese": "<the reply translated into Vietnamese, for the staff to understand it>",
 "todo": ["<short action for staff, in Vietnamese>", ...]}
"todo" is an empty list when staff need to do nothing.`,
    );
  const parts = [`The guest's message(s), as pasted by staff:\n${pasted}`];
  if (instruction) {
    if (previous) parts.push(`Your previous draft (staff wanted it changed):\n${previous}`);
    parts.push(
      `Instruction from the hotel staff for this reply (it may be in Vietnamese): ${instruction}\nFollow it. It is the hotel's own decision, so it may add facts or offers that are not in the guideline, and it overrides the rules above where they conflict. Still write in the guest's language, unless the instruction asks for another language.`,
    );
  }
  const body = await callDeepSeek(settings, system, parts.join("\n\n"), { response_format: { type: "json_object" }, max_tokens: 2000 });
  let parsed;
  try {
    parsed = JSON.parse(body.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    parsed = { reply: body };
  }
  const field = (k) => String(parsed[k] || "").trim();
  const reply = field("reply");
  if (!reply) throw new Error("DeepSeek returned an empty reply.");
  const text = [field("greeting") || greeting.replace("{name}", "Guest"), reply, field("signoff") || signature].filter(Boolean).join("\n\n");
  return { text, language: field("language"), languageVi: field("language_vi"), vietnamese: field("vietnamese"), todo: Array.isArray(parsed.todo) ? parsed.todo.map(String).filter((t) => t.trim()) : [] };
}
