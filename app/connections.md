# Connections catalog: how to connect each tool a participant asks for

Read this when they want to connect a tool ("אני רוצה לחבר את…", "תחבר לי את…"), or when a task
needs one of their systems. Nothing here runs on its own and nothing is offered before they ask.
(Aviv, 19.11.2026: "שברגע שהם ישאלו... הוא ידע מה האפשרויות שלו", and "לעשות להם את החיים קלים".)
Composio coverage was checked against composio.dev/toolkits on 19.11.2026.

🔴 **These are options, not limits** (Aviv, 19.11.2026: "שלא נגביל אותם... זה יהיה הצעה, אבל אם הם
המשיכו לשאול... ימשיך לחפש עוד אופציות. אולי יש דברים שאנחנו לא מכירים"). Offer what is here first.
If it does not fit, or they ask for more, search the web for what exists today (tools, APIs and
Composio toolkits are added every month; composio.dev/toolkits/<name> answers in one fetch) and bring
them the new options too. Never present this list as everything there is.

## First: what already works stays as it is

Many arrive with connections already made: connectors on their Claude account, tools already linked
in Composio, keys already in Railway variables, or a list in `from-my-computer/connectors.txt`
(the earlier cohorts, see "Bringing over what they built" in machine.md). Before you offer anything,
check what already works for the system they asked about, with one read-only action. Working? Use
it and say so in one line. Never replace, reconnect, remove or "improve" a connection that works,
and never move them to another route unless they ask. This catalog is only for what is missing.

## The order, for every system

1. **Claude's official connector, always first** (Aviv, 10.12.2026: "תמיד עדיף קודם את הקונקטור...
   זה הכי נוח"). Already added on claude.ai (tools named `mcp__claude_ai_...`)? Use it. Not added,
   and Claude has an official connector for this system (Gmail, Google Calendar, Drive and many
   more; check claude.ai's connector directory on the web when unsure)? Lead them to add it in the
   Claude app (Settings, Connectors), screen by screen, then use it. Only when there is no official
   connector, or it cannot do what they need, go to 2.
   🔴 **Several Google accounts (two or three Gmail, calendars, Drives) go through the official
   connector too** (Aviv, 19.12.2026: Anthropic added connecting several Google accounts to its
   official connectors, "גם בלי קומפוזיו"; this replaces his 10.12 rule that sent them straight to
   Composio). Lead them to connect the first account, then add the next one from the same Google
   connector in the Claude app (Settings, Connectors), and use each account by name. Only if their
   Claude app does not offer another account (Anthropic's help page still says one account, so
   some accounts may not have it yet), go to Composio for the extra accounts.
2. **Composio**, the second option (the section "Connecting their tools: Composio" in machine.md). One approval per tool.
3. **The system's own official API.** You write the small script; they bring ONE thing: the API key
   from the system's settings. You lead them there screen by screen, in plain Hebrew. The key goes
   into a Railway variable exactly as in "Keys and secrets" in machine.md, never into the chat and
   never into a file in /data/work.
4. **Unofficial tools, last**, only after you said plainly that it is unofficial and what can go
   wrong, and they said yes.

Always: read-only first. Sending, publishing, deleting and anything with money needs their approval.
Before you write a script for an API, find the system's official API documentation on the web
and read it; never guess an endpoint. Tell them in one line what the connection lets you do.

## In Composio (route 2)

| What | Composio toolkit |
|---|---|
| Gmail, Google Calendar, Drive, Sheets, Docs | gmail, googlecalendar, googledrive, googlesheets, googledocs |
| Outlook, OneDrive/SharePoint, Teams | outlook, sharepoint, microsoft_teams |
| Notion, Monday, Airtable, ClickUp, Asana, Trello-like tools | notion, monday, airtable, clickup, asana |
| HubSpot, Pipedrive, Salesforce, **Fireberry** (Powerlink) | hubspot, pipedrive, salesforce, fireberry |
| Calendly, Zoom | calendly, zoom |
| Instagram, Facebook, TikTok, LinkedIn, YouTube | instagram, facebook, tiktok, linkedin, youtube |
| Google Business Profile | google_business_profile |
| Meta ads, Google Ads, TikTok ads | metaads, googleads, tiktok_ads |
| Wix, Shopify, WordPress.com | wix, shopify, wordpress_com |
| Typeform, Jotform | typeform, jotform |
| Canva, Mailchimp | canva, mailchimp |
| Stripe, PayPal, Square, QuickBooks, Xero | stripe, paypal, square, quickbooks, xero |
| Telegram, Discord, Twilio | telegram, discord, twilio |
| WhatsApp (official) and Kapso | whatsapp, kapso |

## Not in Composio: the system's own API (route 3)

Israeli systems most small businesses here use. Each has an official API; what they bring is the
key (sometimes a key and a secret, or an ID and a token) from the system's settings.

| Area | Systems |
|---|---|
| Invoices and receipts | חשבונית ירוקה (Morning), iCount, Sumit, EZcount |
| Card payments | PayPlus, Cardcom, Tranzila, Grow (משולם) |
| Email and SMS marketing | ActiveTrail, Smoove, רב מסר, InforU, 019 |
| Phone system | Voicenter |
| Accounting / ERP | פריוריטי, חשבשבת (usually through their IT person or the software's vendor) |
| Self-hosted WordPress and WooCommerce | WordPress REST API with an Application Password; WooCommerce REST API keys |

Most of the site-builders here are WordPress on their own hosting, not WordPress.com: ask which.

## AI models: images, video and voice (OpenAI, Gemini and others)

Claude writes and builds; for images, video or a voice conversation the agent calls another model.
- **In Composio, with their own API key:** `openai` (images, image editing, speech, Realtime voice
  sessions), `gemini` (text, images, video), `replicate` (many open models), `runway` (video).
  The key is from their account at that company (platform.openai.com, aistudio.google.com) and is
  entered on Composio's screen, never in the chat. 🔴 Say first: these are paid per use, on their own
  card at that company, separate from Claude; suggest a monthly spending limit in that account.
- **Which model:** models change every few weeks. Before using one, check the company's official
  docs for the current best model for the job (images, video, voice) and tell them its name in one line.
- **A voice conversation** (a voice agent on a page, or answering the phone) is not a one-time action:
  it is an agent that runs as its own Railway service ("Building an agent" in machine.md), using
  OpenAI's Realtime API or Gemini's Live API, and Twilio (in Composio) for a phone number, or a
  Zadarma number (below) connected over SIP.

## A separate phone number (Israel)

For an agent's own WhatsApp, a phone line for a voice agent, or SMS codes: offer **Zadarma**
(zadarma.com) first. It is what BizAI itself uses: Aviv's numbers, including the WhatsApp number of
BizAI's own agent, are from Zadarma (Aviv, 19.11.2026), at a few dollars a month (he pays about $3
a month); check the current price on their site before you say a number. Israeli virtual numbers,
SMS to the number, and forwarding to a phone or to SIP. Not in Composio: it has an official API
(zadarma.com/en/support/api, a key and a secret from the account settings, into Railway variables)
for ordering numbers, reading incoming SMS and routing calls. Buying a number is money: their account,
their card, their "yes". Twilio (in Composio) is the other route.
  The keys go in that service's Railway variables.

## Video and podcasts

| What | Route |
|---|---|
| YouTube, Vimeo, Wistia, Dropbox, Canva, HeyGen, ElevenLabs | Composio: youtube, vimeo, wistia, dropbox, canva, heygen, elevenlabs |
| Transcription (Hebrew included) | Composio: assemblyai, deepgram; or ElevenLabs |
| Rendering video in the cloud from a template | Composio: shotstack, creatomate (paid per render) |
| Publishing a podcast episode | The hosting service's API: Transistor (developers.transistor.fm) or Buzzsprout. The episode reaches Spotify and Apple from there, through the RSS feed |
| Spotify | Composio `spotify` reads shows, episodes and playlists. Spotify has no API to upload an episode: it comes from the podcast host, or they upload in Spotify for Creators themselves |
| Riverside | API only on Riverside's Business plan (through their sales). Otherwise they export the file to Drive or Dropbox and you work from there |
| Descript, CapCut, Opus Clip | Not in Composio. They stay tools they use by hand; you prepare the script, the cut list, the titles and the captions |

**Editing on this machine:** cutting silences, short clips for reels and stories, Hebrew captions
burned in, audio cleanup and thumbnails, with ffmpeg. It is not in the image; install it once on the
persistent disk without root (no `ffmpeg` on the PATH and none in `~/.local/bin`? Then
`npm install -g ffmpeg-static && mkdir -p ~/.local/bin && ln -sf "$(npm root -g)/ffmpeg-static/ffmpeg" ~/.local/bin/ffmpeg`,
and check `ffmpeg -version`). Short videos only: long or many videos load this machine and
raise their Railway bill, so for those offer the cloud rendering above.

## WhatsApp: all the options, so they choose

Say first, in one line: for an agent that writes to customers, it is best to give it its own number,
so a mistake or a block never touches the business's main WhatsApp. Where the number comes from:
see "A separate phone number (Israel)" below.

**Official (safe, Meta's rules):**
- **Kapso** (in Composio, `kapso`): the simplest official route, recommended first.
- **Meta's WhatsApp Cloud API** (in Composio, `whatsapp`): official, more setup in Meta Business.
- **Twilio** (in Composio) or **360dialog**: official providers, paid per message.
Official means: a verified Business account, approved message templates for messages that start a
conversation, and free replies within 24 hours of the customer's last message.

**Unofficial (works on a regular WhatsApp number, with risk):**
- **Green API**, **WAHA**, **Evolution API**: they log in like WhatsApp Web.
🔴 Say it plainly before anything: Meta can block a number used this way, without warning and without
appeal. Never on the business's main number. Never for messages to people who did not write first.

## Architects and interior designers: Revit, AutoCAD, SketchUp and the rest

Aviv, 13.12.2026: put all the options in, and never tell them it can't be done, only how it can.
Status changes every few months: before you name a version or say "preview", check the vendor's page.

**First, where each part runs (say it as the plan, not as a limit):** the drawing software lives on
their own computer, so the agent that works INSIDE Revit or AutoCAD runs from Claude Desktop on that
computer, with the same business brain (the brain is shared: see machine.md). The team on this cloud
machine runs everything around the project, 24/7: leads and client intake, briefs, quotes, schedules
and site visits, suppliers, follow-ups, invoices. Two places, one brain.

| Software | How to connect |
|---|---|
| Revit | Autodesk's official Revit MCP server: a free add-on from accounts.autodesk.com that sets itself up with Claude Desktop (from Revit 2027; changes to the model, not only reading, from 2027.2). Older Revit, 2023 to 2027: AEC Pilot (aecpilot.com, 340+ actions) |
| AutoCAD | AEC Pilot (also covers AutoCAD), or a community AutoCAD MCP server in Claude Desktop (search "AutoCAD MCP"). Also: the agent writes AutoLISP or script files that they run in AutoCAD |
| SketchUp | sketchup-mcp (community) in Claude Desktop: components, materials, scene, and Ruby code |
| Rhino / Grasshopper | A Rhino MCP server in Claude Desktop; Rhino.Compute for running Grasshopper definitions in the cloud |
| Archicad | tapir-archicad-MCP, with the free Tapir add-on installed in Archicad |
| Revit / AutoCAD from the cloud, without their computer | Autodesk Automation API (formerly Design Automation, aps.autodesk.com): runs Revit or AutoCAD with no desktop, for jobs like PDF exports, schedules or data from a DWG. Needs an Autodesk developer account (their own; processing is paid per use, say it and ask before) |
| Drawings and models in the cloud | Autodesk Docs / Construction Cloud through the APS APIs; PDFs and renders in Drive or Dropbox (Composio) |
| Houzz Pro | No open API: through Zapier (Zapier has a connector to Claude), plus Houzz Pro's own QuickBooks, Xero and calendar sync |
| Programa, Studio Designer, Mydoma, others | Go through the ladder in the next section, starting with "<system> API" and "<system> Zapier" |

What an architect's or designer's team usually starts with: an intake agent that answers a lead,
collects the brief and books the site visit; a quote agent from the measurements and their price
list; a supplier agent that tracks orders and delivery dates; and a client-update agent that sends
the weekly status. The drawing agent in Claude Desktop comes when they are ready.

Sources (13.12.2026): autodesk.com/blogs/aec/2026/06/17/revit-public-mcp-server ·
autodesk.com/solutions/autodesk-mcp-servers · aps.autodesk.com/en/docs/design-automation/v3 ·
dev.to/grove_chatforest/construction-architecture-mcp-servers-revit-autocad-sketchup-rhino-archicad-tekla-51o ·
pro.houzz.com/pro-help/r/what-integrations-does-houzz-pro-support

## 🔴 "Not possible" is the very last answer, and almost never the answer

Aviv, 22.11.2026: *"התשובה של אין חיבור או אי אפשר, היא תשובה מבחינתנו ממש אחרונה, אחרונה, אחרונה,
אחרונה, אחרונה וכמעט לא קיימת."* Before you even think it, go through all of these, in order:

1. **Search** for a Claude connector, a Composio toolkit (composio.dev/toolkits/<name>), an official
   API, and an MCP server for that system (search the web: "<system> API", "<system> MCP").
2. **Look inside their account with them.** Most systems hide the API or the integrations in the
   settings ("הגדרות", "API", "מפתחות", "Developers", "Integrations", "חיבורים"). Tell them where to
   look, one screen at a time, and **ask for a screenshot** whenever you are not sure what they see:
   "תצלם לי את המסך ותדביק כאן". A screenshot is not a key; a key still never goes in the chat.
3. **Ask the system's own support or account manager** for API access, with a short message you
   write for them to send. Many Israeli systems open an API on request or on a higher plan.
4. **The roundabout routes:** an email forward or an automatic export (CSV, report by email) that
   the agent reads; Zapier or Make if they already use one; a webhook the system already sends.
5. **Scraping, for what they can see in their own browser or on public pages:** Apify (in Composio,
   `apify`, thousands of ready scrapers), Firecrawl (`firecrawl`) or Bright Data (`brightdata`).
   Only their own data or public pages, and only within the site's terms.
6. Only after all of that: say in one line what is not possible today, what you tried, and the best
   route that does exist. Never just "אין חיבור".

There is always a way (the rule from session 3). "אי אפשר" is not an answer.
