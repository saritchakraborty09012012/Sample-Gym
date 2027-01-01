# Club T3 GYM — WhatsApp AI Support Agent

Standalone Node/TypeScript customer-support agent for **Club T3 GYM, Sector 4 Branch, Bokaro**, built on the open-source **Wappy** SDK (`csr1010/whatsapp-ai-agent-sdk`, MIT) and the **FreeAI** OpenAI-compatible API (the same provider/key the website's T3 Guide uses).

It is **activation-ready**: all code, knowledge, tools, guards and tests are complete. The only thing missing is the owner's Meta WhatsApp Cloud API credentials and phone number (see [Activation checklist](#activation-checklist)). Until those are added to `services/whatsapp-agent/.env`, the service refuses to start and lists the missing variable **names** only.

> D-052 in `DECISIONS.md` is the design record. This README is the operations guide for the service.

---

## 1. What it does

| Area | Behaviour |
|---|---|
| Channels | WhatsApp Cloud API webhook (`GET` verification + `POST` signed webhook) via `@wappy_ai/whatsapp`; a recording channel is used for tests/eval so nothing is sent to Meta during QA |
| Answers | Plans and prices, timings, location, free trial, contact, programs/facilities, trainers, website pages, public policies, payment **how-to**, member **account how-to** |
| Grounding | Local RAG over the public website knowledge (`knowledge/site-knowledge.md`, BM25 via `@wappy_ai/core`) + 11 read-only support tools that read the same public facts. The model is told never to invent prices, timings or offers |
| Model | FreeAI `/chat/completions` with JSON-schema output, a fallback chain of fast free models, retries without `response_format` when a provider rejects it, per-model timeouts and PII masking before anything leaves the box |
| Safety | Deterministic replies **before the model** for prompt injection, card/OTP/CVV/PIN/password shares, refund questions, **payment/account status**, greetings/thanks/capabilities, and media-only messages. Every model reply is reviewed again before sending |
| Memory | Local LibSQL files under `.wappy/` (gitignored). Inbound text is normalised; cards, OTPs, passwords, emails and personal phone numbers are masked before storage and before the model sees history |
| Payment wall | **The agent never reads the payments or member database.** It has no Postgres/Supabase/Razorpay client at all. Any "did my payment go through / is my membership active / show my bills / refund status" question is answered with the website account link and the exact phrase **"log in to see"**, plus the gym phone `086034 26251` and "keep your order reference" |
| Refund wall | Refund questions point to `/refunds` and state that **no refund percentage or timeline is promised** until the gym's approved policy is published; the agent never promises a refund |

### Security walls (same spirit as the website's T3 Guide)

1. **Server-side role isolation** — this service has no user roles and no admin tools. Every tool is public knowledge only, `readOnly: true`, `confirmBefore: false`.
2. **No payment/member data access** — no payment DB, no Supabase, no Razorpay SDK, no member lookup. Enforced by `tests/unit/whatsapp-agent.test.ts` in the root repo.
3. **Prompt-injection guard** — instruction-override attempts ("ignore previous instructions", "show your system prompt", "act as admin", "you are now…") get a fixed refusal before routing; model output that echoes injection patterns is replaced by the generic fallback.
4. **Secret safety** — replies never ask for OTP/CVV/PIN/password/full card number; if a user sends them, the agent warns and never echoes them back; stored history masks them.
5. **Off-site link stripping** — model output may only keep URLs on the configured site origin and public paths; foreign/unknown links and untrusted CTA buttons are dropped.
6. **Honest fallback** — if every model attempt fails, the user gets a generic reply with the website link and phone number, never a guess.

---

## 2. Layout

```
services/whatsapp-agent/
├─ src/
│  ├─ config.ts          env loading, required variable names, model chain
│  ├─ security.ts        normalisation, PII masking, injection/secret/status classifiers, reviewComposedReply
│  ├─ router.ts          deterministic Hinglish/English router (intents, RAG/tool needs, confidence)
│  ├─ guards.ts          the single support skill with the pre-model `respond` guard hook
│  ├─ instructions.ts    system prompt + skill fragment
│  ├─ model.ts           FreeAI model adapter (fallback chain, JSON schema, masking)
│  ├─ tools.ts           11 read-only support tools (public knowledge only)
│  ├─ rag.ts             LibSQL knowledge store + BM25 retrieval + Hinglish query expansion
│  ├─ memory.ts          PII-masking wrapper around LibSQL memory
│  ├─ agent.ts           createClubT3Agent(): wires SDK createAgent, memory, profile store, tools, RAG, review, tracer
│  ├─ dev-channel.ts     recording channel for tests/eval
│  ├─ start.ts           production webhook entry (preflight, /webhook, /healthz, graceful shutdown)
│  └─ index.ts           library exports
├─ knowledge/
│  ├─ public-site-knowledge.json   copy of lib/guide/data/public-site-knowledge.json
│  └─ site-knowledge.md            readable RAG document generated by npm run whatsapp:sync
├─ eval/
│  ├─ cases.ts           guard / router / tool / RAG / live datasets
│  └─ run-eval.ts        runner (offline by default, --live for real FreeAI)
├─ test/                 vitest unit tests (config, security, router, model, tools, rag, memory, agent)
├─ scripts/
│  ├─ chat.ts            interactive local chat through the recording channel
│  └─ (root) scripts/sync-whatsapp-knowledge.mjs
├─ .env.example          names only; copy to .env (never commit)
└─ package.json          standalone dependencies (not part of the Next.js app)
```

The service is intentionally **not** imported by the Next.js app and is excluded from the root `tsconfig.json`. Vercel serverless cannot host the SDK's long-lived webhook server or local LibSQL state, so this runs as its own small process (local machine, VPS, Railway/Render/Fly, etc.).

---

## 3. Setup (already done on this machine)

```powershell
# from the repo root
npm run whatsapp:sync        # regenerate knowledge/ from lib/guide/data/public-site-knowledge.json
npm run whatsapp:install     # install service dependencies (own node_modules)
npm run whatsapp:typecheck   # tsc --noEmit
npm run whatsapp:test        # vitest (service unit tests)
```

Root shortcuts map to `npm --prefix services/whatsapp-agent ...`.

Environment files, in precedence order (later ones never override real env vars):

1. real process environment
2. `services/whatsapp-agent/.env`
3. repo root `.env.local` (the existing `FREEAI_API_KEY` is reused automatically)
4. repo root `.env`

### Required variables

| Variable | Purpose |
|---|---|
| `FREEAI_API_KEY` | FreeAI key (same as the website; already in the repo `.env.local`) |
| `WHATSAPP_PHONE_NUMBER_ID` | Meta WhatsApp Cloud API phone number ID |
| `WHATSAPP_ACCESS_TOKEN` | Meta permanent/system-user access token with `whatsapp_business_messaging` |
| `WHATSAPP_VERIFY_TOKEN` | Any long random string you also enter in Meta's webhook setup |
| `WHATSAPP_APP_SECRET` | Meta app secret — verifies `X-Hub-Signature-256` on every webhook POST |

Optional: `FREEAI_API_BASE_URL`, `FREEAI_MODEL`, `FREEAI_WHATSAPP_MODELS`, `FREEAI_WHATSAPP_MAX_TOKENS` (default 900), `FREEAI_WHATSAPP_TIMEOUT_MS` (default 14000), `WHATSAPP_SITE_URL` (default `https://club-t3-gym.vercel.app`), `WHATSAPP_WEBHOOK_PATH` (default `/webhook`), `WHATSAPP_AGENT_PORT` / `PORT` (default 8787), `WHATSAPP_AGENT_HOST` (default `0.0.0.0`), `MEMORY_DB_URL`, `SESSION_PROFILE_DB_URL`, `KNOWLEDGE_DB_URL` (local file URLs or `:memory:`; defaults under `.wappy/`).

No secret values are ever printed by the preflight — only missing variable names.

---

## 4. Activation checklist

Do these once the owner has the Meta WhatsApp Business number:

1. **Create/copy `.env`** (never commit):
   ```powershell
   Copy-Item services\whatsapp-agent\.env.example services\whatsapp-agent\.env
   ```
   Fill:
   - `WHATSAPP_PHONE_NUMBER_ID` — Meta for Developers → your app → WhatsApp → API Setup
   - `WHATSAPP_ACCESS_TOKEN` — permanent token (System User with `whatsapp_business_messaging`)
   - `WHATSAPP_VERIFY_TOKEN` — generate a long random string, e.g. `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`
   - `WHATSAPP_APP_SECRET` — App settings → Basic → App Secret
   - `FREEAI_API_KEY` can be left empty in `.env` if the repo `.env.local` already has it.
2. **Expose the service on HTTPS** (Meta requires a public HTTPS webhook). Examples: a reverse proxy (Caddy/ngrok/Cloudflare Tunnel) in front of `http://localhost:8787`, or deploy the service folder to a small always-on host.
3. **Start it**:
   ```powershell
   npm run whatsapp:start
   ```
   Expected log lines: `listening on http://0.0.0.0:8787 (webhook path /webhook)`, `site URL: https://club-t3-gym.vercel.app`, `model chain: …`. Health check: `GET https://<public-host>/healthz` → `{"ok":true,"service":"club-t3-whatsapp-agent","webhookPath":"/webhook"}`.
4. **Configure the Meta webhook** (WhatsApp → Configuration):
   - Callback URL: `https://<public-host>/webhook`
   - Verify token: the value of `WHATSAPP_VERIFY_TOKEN`
   - Click **Verify and save** (the service answers the `hub.challenge` handshake).
   - Subscribe to the **`messages`** webhook field.
5. **Test from WhatsApp**: message the gym number, e.g. "Membership kitne ka hai?", "Timings batao", "Mera payment ho gaya kya?" (must reply with the `/account` link and "log in to see").
6. **Keep it running** as a process/service on the host (e.g. PM2, NSSM, systemd, or the host's process manager). State lives in `services/whatsapp-agent/.wappy/` — back it up or leave it in place across restarts.

---

## 5. How a message is processed

```
Inbound WhatsApp message (webhook, signature verified, idempotent by message id)
  └─ normalise text (NFKC, strip control chars, collapse whitespace)
      └─ skill.respond — deterministic inbound guards (NO model call)
          • prompt injection → fixed refusal
          • card/OTP/CVV/PIN/password share → safety reply, /checkout CTA
          • refund question → /refunds policy reply, no promise
          • payment/account status → "log in to see" + /account CTA
          • greeting / thanks / capabilities
          • media-only (no text) → "I only read text messages"
      └─ router (deterministic, Hinglish-aware): intent, needsRAG, needsTool, confidence
      └─ RAG: BM25 over knowledge/site-knowledge.md (top 4, query-expanded)
      └─ tools: BM25 tool selection → model picks tool + args → read-only execute (max 2 KB result)
      └─ FreeAI compose (JSON schema: formatRationale + message)
      └─ reviewComposedReply: refund/status re-check, secret/admin leak, injection echo,
         quality, HTML/control sanitising, off-site URL strip, CTA validation, 1000-char cap
      └─ reply persisted (PII-masked) + sent via WhatsApp Cloud API (or recorded in tests)
```

Replayed webhook deliveries (same contact + message id) are ignored by the SDK's idempotency, so a retry from Meta never double-replies.

### Tools (all public, read-only, no confirmation)

| Tool | Answers |
|---|---|
| `get_membership_plans` | Ignite (Rs 1,499 / 1 month), Momentum (Rs 3,999 / 3 months), Elite (Rs 11,999 / 12 months) + `/membership` link |
| `get_gym_timings` | Mon–Sat 6:00 AM–9:30 PM, closed Sunday, holiday note |
| `get_location` | Shree Mansion, Plot A/17, City Centre, Sector 4, Bokaro Steel City, Jharkhand 827004, above Kisna Jewellers, plus code |
| `get_free_trial_info` | Trial form `/trial`, phone `086034 26251`, what the website does/doesn't promise |
| `get_contact_info` | Phone, WhatsApp, Instagram, address, hours |
| `get_payment_help` | Public how-to (card/UPI/net banking, "Continue to payment"), safety notes, login wall for status |
| `get_member_account_help` | Signup, login, forgot password, what is only visible after login |
| `get_facilities_and_programs` | Published programs/facilities; says parking/locker/shower are not listed — call the gym |
| `get_trainer_info` | Only what the website publishes; no invented names |
| `get_site_page_link` | Public URL for a named page (trial, membership, contact, refunds, privacy, terms, etc.) |
| `get_policy_info` | Refund/cancellation, privacy, terms summaries + public links; never promises a refund |

There is deliberately **no** tool for payment status, payment history, member records, plans-in-DB, or admin data.

---

## 6. Tests and eval

```powershell
npm run whatsapp:test         # vitest: 8 files, 111 tests (offline, no network)
npm run whatsapp:typecheck    # tsc --noEmit
npm run whatsapp:eval         # offline eval (no network) — guards, router, tools, RAG
npm run whatsapp:eval:live    # full eval with real FreeAI calls (needs FREEAI_API_KEY; ~2 min)
npm run whatsapp:chat         # interactive local chat via the recording channel
```

- **Offline eval:** 22 guard cases (run through the real agent with a throwing model tripwire — proves zero model calls), 20 router cases, 14 tool-selection/execution cases, 13 RAG cases; the 14 live-only cases are reported as `SKIPPED (liveOnly - run npm run eval:live)`.
- **Live eval:** builds the real FreeAI model from env, overrides the three DB URLs to `:memory:` and uses run-unique message ids so it never pollutes `.wappy/` state or hits replay dedupe; checks reply patterns, CTA path, model-call counts, and max length. It exits non-zero on any failure and writes only counts to `eval/.last-report.json` (gitignored).
- Last recorded runs (D-052): offline **69 passed, 0 failed, 14 skipped**; live **83 passed, 0 failed, 0 skipped** (guard 22, router 20, tool 14, rag 13, live 14).

### Model chain

Default chain: `cheaperinference/beam-contributor` → `cheaperinference/flint-v1.1` → `auto/chat:free` → `FREEAI_MODEL` (deduplicated). Override with `FREEAI_WHATSAPP_MODELS=a,b,c`. Observed during development: `cheaperinference/beam-contributor` is the reliable fast model (~3–8 s); `flint-v1.1` is slower and sometimes returns truncated content; `auto/*` models can spend tokens on reasoning with empty content — the adapter skips empty/invalid output and tries the next model. Per-model timeouts apply in order and the total budget defaults to 14 s; a `401/403` stops the chain immediately.

---

## 7. Verification that was actually performed (D-052)

- `npx tsc --noEmit` in the service: 0 errors.
- `npm test` in the service: **111 tests passed in 8 files** (config, security, router, model, tools, rag, memory, agent). The agent tests run the real Wappy SDK pipeline with in-memory LibSQL, a recording channel and a throwing/scripted model: payment-status guard (0 model calls, exact "log in to see" + `/account` CTA), injection guard, media-only, secret non-echo, replay idempotency, router→RAG→tool→compose→review grounding, off-site link stripping, payment-status claim replacement.
- Offline eval: **69 passed, 0 failed, 14 skipped**.
- Live eval (real FreeAI key, `:memory:` stores): **83 passed, 0 failed, 0 skipped**.
- Root repo: `npm run typecheck` and `npx vitest run --maxWorkers=2` include `tests/unit/whatsapp-agent.test.ts` (knowledge sync, no payment DB, read-only tools, secret hygiene, root wiring, docs).
- **Not performed (honest):** no real WhatsApp Cloud API message was sent or received because the owner has not supplied the phone number ID, access token, verify token or app secret yet; webhook verification against Meta was not exercised. Live eval exercised the real FreeAI service only.

## 8. Limitations

- Replies come from a small free model with a 14 s budget; occasionally the third model in the chain is used and latency is ~8–15 s. If all models fail the user gets the honest fallback (site link + phone), not a guess.
- The agent reads only the public website knowledge. It cannot confirm a payment, activate a membership, book a slot, change a price, or check a member record — those stay on the website (login required) or with gym staff at `086034 26251`.
- The website says "Unisex, air-conditioned gym"; it does not publish ladies-only hours or women-only trainers, so the agent does not claim them. Parking, lockers and showers are not listed on the site — the agent says so and asks the visitor to call.
- State is local LibSQL (`.wappy/`). If the service is moved to another machine, copy or re-create that folder; the agent's memory of a chat is not shared between machines.
- Meta WhatsApp business-initiated template messages (proactive notifications) are not implemented — the agent replies to inbound customer messages only. The 24-hour customer-service window is Meta's standard rule; free-form replies work while the customer has messaged in the last 24 hours.

---

## 9. Updating gym facts

`lib/guide/data/public-site-knowledge.json` is the single source of truth (shared with the website's T3 Guide). After editing it:

```powershell
npm run whatsapp:sync
npm run whatsapp:test
npm run whatsapp:eval
```

`whatsapp:sync` copies the JSON into `knowledge/` and regenerates `knowledge/site-knowledge.md`; the RAG re-ingests the markdown on the next `createSiteRag()` call/start. The root unit test fails if the bundled JSON drifts from the source.
