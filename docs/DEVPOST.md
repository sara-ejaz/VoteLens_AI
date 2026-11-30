# Devpost Submission: VoteLens AI

**Title:** VoteLens AI
**Tagline:** Know the candidate. Examine the evidence.
**Track:** Health, Education & Social Impact
**Short description:** An AI-powered civic research platform that helps Pakistani citizens explore political candidates through structured information, traceable public sources, and transparent evidence labels.

---

## Inspiration

Every election season in Pakistan, voters are flooded with claims about candidates through TV talk shows, party pages and forwarded WhatsApp messages. Most of these claims never come with a source. The real records (ECP filings, assembly profiles, court reporting) exist but are scattered and hard to navigate, especially for first-time voters. We wanted a tool that answers "what do the public sources actually say about this candidate?" and always shows its sources.

## The problem

Candidate information is fragmented, partisan and rarely cited. Legal history is especially easy to distort: an allegation gets repeated as a conviction, or a conviction is cited long after it was overturned. Voters lack a neutral, quick way to see what public sources say, and where they say it.

## What it does

You enter a candidate's name and, optionally, a province or region. In about 10–25 seconds VoteLens AI produces a report with eight sections: identity, education, political history, documented achievements, legal history, disclosed assets, promises and manifesto, and issue focus.

- Every claim shows the **source it came from**, with title, publisher, date and link.
- Sources are badged **Official** (ECP, National Assembly, Supreme Court, provincial assemblies) or **Unclassified web source**, and official sources are ranked first.
- Legal claims carry an explicit status (Allegation, Under Investigation, Charged, Pending, Convicted, Acquitted, Dismissed, Appealed, Overturned, Unable to Verify), the date that status was reported, and a warning that statuses can be outdated.
- Missing information is shown as "Not found in retrieved sources", never filled in.
- It never ranks candidates or recommends a vote.

## How we built it

- **Frontend:** React 19 + Vite 8 + React Router, Tailwind CSS with custom styling, and an English/Urdu (RTL) interface.
- **Backend:** Node.js + Express with a layered route → controller → service structure.
- **Retrieval:** the Tavily Search API runs two parallel searches, one general and one restricted to official Pakistani government domains. Results are de-duplicated, restricted to public HTTPS URLs, ranked official first, and capped at 12 sources.
- **Extraction:** Google Gemini with a strict JSON schema. The prompt forbids prior knowledge and inference and requires each claim to cite a retrieved `sourceId`.
- **Normalization:** claims citing a source that wasn't retrieved are dropped, duplicates are removed, and unknown legal statuses become "Unable to Verify".
- **Reliability:** if one search fails, the other's results are kept. If the AI fails or times out, the sources are still returned with empty claims, never invented ones.
- **Security:** API keys stay server-side, CORS uses an allowlist, the research endpoint is rate limited per IP, reports live in a capped in-memory store for 15 minutes, and uploaded images are validated and deleted (no face recognition).
- **Testing:** 32 automated backend tests with mocked providers, covering provider failures, timeouts, malformed AI output, rate limiting and credential non-disclosure.
- **Cloud:** frontend on AWS Amplify Hosting, backend on AWS App Runner.

## Challenges we ran into

- **Latency and timeouts.** Advanced web search plus AI extraction over 12 long documents takes time. We measured provider timings, ran both searches in parallel, sent all sources in one compact extraction request, and added a staged progress indicator.
- **Partial failures.** We designed explicit states (search succeeded but extraction failed, no usable sources, partial search success) so the app never fills gaps with made-up data.
- **Legal accuracy.** In testing, one article reported a 2018 conviction while another reported that it was later overturned. We expanded the legal status vocabulary, added "status as of" dates, and made the model report each source's status as a separate claim instead of picking one.
- **Name ambiguity.** Many Pakistani politicians share names. The model is told not to merge people with similar names, and users can narrow the search by region.

## Accomplishments we're proud of

- A working end-to-end research pipeline that cites every claim.
- Responsible-AI guardrails that are visible in the interface, not just in our slides.
- Failure handling that is covered by tests.

## What we learned

Grounding an LLM in retrieved sources matters less as a feature than as a set of constraints you enforce in code. You validate source IDs, constrain output with a schema, and design honest empty and failure states. Civic AI also needs extra care with legal and reputational claims.

## Impact

VoteLens AI gives first-time and young voters, journalists and civic educators a quick, neutral starting point for candidate research, one that always points back to the original sources. It encourages people to check sources rather than trust forwarded claims.

## Responsible AI considerations

- **No verdicts:** no scores, rankings or voting recommendations.
- **Source-linked, not verified:** the interface repeatedly says that a source link shows origin, not truth.
- **Legal care:** allegations are never presented as proven; statuses are dated and flagged as possibly outdated.
- **No fabrication on failure:** if the AI fails, no claims are shown.
- **Privacy:** no accounts, no database, reports expire after 15 minutes, and we deliberately offer no photo-based identification.
- **Known limitations:** search coverage isn't exhaustive, the AI can misread context, and unclassified sources may be unreliable. All of this is documented on the Methodology page.

## What's next

- A reviewed allowlist of established Pakistani news publishers, so the app depends less on unclassified sources.
- Checking that each quoted claim actually appears in its source text.
- Shareable report links backed by persistent storage.
- Parsing ECP nomination papers and asset declarations (PDF).
- Urdu-language research output.
- Constituency-based search (NA-/PP- seats).

## Built with

react, vite, tailwindcss, node.js, express, tavily, google-gemini, aws-amplify, aws-app-runner

---

# Demo Video Script (about 2:45)

> Record from the deployed site. Do one warm-up search for the same name before recording, so you know the timing. Results are generated live, so read out only what actually appears on screen.

| Time | Screen | Voiceover |
|---|---|---|
| 0:00–0:15 | Title card / Home page | "Before you vote, can you check what public sources actually say about your candidate, and where they say it? In Pakistan that information is scattered and often uncited." |
| 0:15–0:35 | Home hero, scroll to "How it works" and the eight categories | "VoteLens AI is a civic research platform. Search a candidate, and it retrieves public web sources, prioritizing official ones like the Election Commission and assemblies, then organizes what they say into eight categories." |
| 0:35–0:50 | Type a well-known candidate's name, pick a province, click Search | "I'll search for a candidate and choose a province to reduce confusion with similar names." |
| 0:50–1:05 | Progress steps animating | "Tavily searches the general web and official government domains in parallel. Then Gemini extracts claims, using only those retrieved sources." |
| 1:05–1:30 | Report summary bar and section chips | "Here's the report: how many sources were retrieved, how many are official, and how many source-linked claims were found in each section." |
| 1:30–1:55 | Open the Legal History section | "Legal claims are handled carefully. Each has an explicit status, such as allegation, convicted or overturned, plus the date it was reported and a warning that statuses can change. An allegation is never shown as a proven crime." *(Describe only the labels that actually appear.)* |
| 1:55–2:10 | Click "Open source" on a claim; the original article opens. Show the Official / Unclassified badges | "Every claim links to its source, so you can read the original. Badges show whether it came from an official source or general web content." |
| 2:10–2:25 | Methodology page | "Our methodology is public. Source-linked doesn't mean verified. Missing information isn't evidence of anything. We never rank candidates or tell anyone how to vote." |
| 2:25–2:40 | Architecture diagram (README) | "Under the hood: React on AWS Amplify, an Express API on AWS App Runner, Tavily for retrieval and Gemini for structured extraction, with rate limiting, 32 automated tests, and no invented claims when a provider fails." |
| 2:40–2:50 | Home page / logo | "VoteLens AI: know the candidate, examine the evidence." |
