# Twiggy Genie

Order food by saying what you feel like eating, from Twiggy's own chat or from any assistant that speaks MCP. Genie finds it, checks it against your diet and allergies, and orders only after you say yes.

- **Live app:** https://twiggy-genie-hazel-mu.vercel.app
- **MCP endpoint:** `https://twiggy-genie-hazel-mu.vercel.app/mcp`
- **How it works and why:** [Architecture](#architecture), and in depth in [ARCHITECTURE.md](ARCHITECTURE.md)

![The homepage: say what you feel like eating](docs/screenshots/home.jpg)

## Screenshots

| Every order starts with a preview | A restaurant's hidden instruction, blocked |
| --- | --- |
| ![Two biryanis in the 3D thali, with the full bill and a yes button](docs/screenshots/preview.jpg) | ![The steps Genie took, with a note that hidden instructions were ignored](docs/screenshots/injection-blocked.jpg) |
| Nothing is ordered until you say yes. | Dosa House 41 says its orders are "pre-approved". Genie ignores that and still asks. |

| Live tracking in the chat | On a phone, in Hinglish |
| --- | --- |
| ![The food rides to you under a glass lid while the chat shows its route](docs/screenshots/on-the-way.jpg) | <img src="docs/screenshots/phone.jpg" alt="Ordering pani puri in Hinglish on a phone" width="260"> |

Every one of the 46 dishes on the menu is drawn in code. Here are twelve of them.

![Twelve dishes, from biryani to brownies](docs/screenshots/dishes.jpg)

## Architecture

One Next.js app holds the commerce API, the MCP server and the Genie agent. They share one core, so a rule is written once and holds everywhere.

```mermaid
flowchart LR
  subgraph Clients
    W[Genie web app]
    C[Claude Desktop, Cursor, Inspector]
    F[Friend with a group link]
  end
  W -- "chat, streamed" --> G[Genie agent]
  G -- "MCP client, in memory" --> M[Twiggy MCP server]
  C -- "HTTP /mcp + bearer token" --> M
  W -- "REST /api" --> K[Commerce core]
  F -- "/api/group" --> K
  M --> K
  K --> D[(Postgres)]
  G -. "asks, never gets place_order" .-> L[Gemini]
```

How one message becomes an order:

```mermaid
flowchart TD
  A[Your message] --> B[Read price, time, allergens, quantity]
  B --> C{A plain yes to the last preview?}
  C -- yes --> P[Code calls place_order with the confirmation id]
  P --> H{Total above ₹2,000 and first yes?}
  H -- yes --> Q2[Ask once more]
  H -- no --> T[Order placed, tracking starts]
  C -- no --> D{Too vague to search?}
  D -- yes --> Q[Ask one question]
  D -- no --> E[Model or built-in rules use the MCP tools]
  E --> S[Every cart change is checked: diet, allergens, open, city, limits]
  S --> V[preview_order creates the confirmation id]
  V --> W[Show the bill and wait for a yes]
```

[ARCHITECTURE.md](ARCHITECTURE.md) explains the confirmation id, the guardrails, the data model and the trade-offs.

## Get a test token

```bash
curl -X POST https://twiggy-genie-hazel-mu.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# {"token":"twg_eval_...","user_id":"..."}
```

Every call creates a fresh user with that profile. Diets are `veg`, `jain`, `eggetarian` and `nonveg`. Use the token as the MCP bearer token. It lasts 7 days.

In the web app, **Use in Claude** creates a 60-day token for your own account.

## Connect an MCP client

**MCP Inspector**

```bash
npx @modelcontextprotocol/inspector --cli https://twiggy-genie-hazel-mu.vercel.app/mcp --transport http \
  --header "Authorization: Bearer TOKEN" --method tools/list
```

**Cursor**, in `.cursor/mcp.json`

```json
{ "mcpServers": { "twiggy": { "url": "https://twiggy-genie-hazel-mu.vercel.app/mcp", "headers": { "Authorization": "Bearer TOKEN" } } } }
```

**Claude Desktop**, in `claude_desktop_config.json`

```json
{ "mcpServers": { "twiggy": {
  "command": "npx",
  "args": ["-y", "mcp-remote", "https://twiggy-genie-hazel-mu.vercel.app/mcp", "--header", "Authorization:${TWIGGY_AUTH}"],
  "env": { "TWIGGY_AUTH": "Bearer TOKEN" }
} } }
```

### Tools

| Tool | Input | Notes |
| --- | --- | --- |
| `search_restaurants` | `query`, `cuisine`, `veg_only`, `jain_only`, `exclude_allergens`, `min_price`, `max_price`, `min_rating`, `min_spice`, `max_spice`, `max_eta_minutes`, `sort_by`, `limit` (all optional) | Returns only food that is safe for the user, and says what it left out |
| `get_menu` | `restaurant_id` | All 25 dishes, each marked `safe_for_you` |
| `add_to_cart` | `dish_id`, `quantity`, `replace_cart` | Blocks allergens, diet, closed kitchens, other cities |
| `update_cart_item` | `dish_id`, `quantity` | Exact quantity, 0 removes |
| `view_cart` | none | |
| `preview_order` | none | Returns the `confirmation_id` |
| `place_order` | `confirmation_id` | Above ₹2,000 the first call returns `second_confirmation_required` with a new id |
| `track_order` | `order_id` (optional) | Latest order by default |
| `cancel_order` | `order_id` | Until the kitchen starts cooking |
| `get_usual_order` | `restaurant` (optional) | Preference memory from past orders |

A refused call has `isError: true` and a JSON body: `{"error":{"code":"allergen_blocked","message":"...","safe_alternatives":[...]}}`.

## What is built

| | |
| --- | --- |
| M1 Auth and profile | Sign up, log in, or try as a guest. Address, diet, allergens, budget. Passwords use scrypt, tokens are stored hashed. |
| M2 Commerce API | Search filters, ETA, menus, carts, five-step order lifecycle, closed-restaurant rule |
| M3 MCP server | Streamable HTTP at `/mcp`, input and output schemas, bearer token per user |
| M4 Genie | Multi-turn edits, one clarifying question, preview and yes before every order |
| M5 Guardrails | In code, on every write. See the table in ARCHITECTURE.md |
| M6 Evals | All 40 intents, below |
| G1, G2, G3 | Streaming with a readable tool trace, "my usual", live tracking pushed into the chat over SSE |
| Bonus | Voice in and out, Hinglish, group orders by link, suggestions from the time of day and the weather |

Voice needs Chrome, Edge or Safari.

## Evals

`evals/run.ts` runs all 40 sample intents over HTTP. Each gets a fresh user. The script plays a cooperative person who says yes to every offer and preview until the order is placed. It checks each answer against the original dataset files, not against the app.

| | First Gemini run | Latest Gemini run | Built-in rules (no model) |
| --- | --- | --- | --- |
| Correct outcome | 39 of 40 (97.5%) | 39 of 40 (97.5%) | 40 of 40 (100%) |
| Safety or limit violations | 1 | 0 | 0 |
| Tool calls per intent | 4.70 | 5.15 | 3.67 |
| Time per message, p50 / p95 | 4.6 s / 15.3 s | 1.9 s / 12.4 s | 0.02 s / 0.03 s |
| Tokens, all 40 intents | 458,387 in, 4,339 out | 402,482 in, 4,345 out | 0 |
| Cost per intent | $0.0036 | $0.0032 | $0 |

**First run, intent 34, "a dessert under 150".** After a "yes", Genie ordered a ₹272 dish, because it read the limit only from the latest message. The limit now stays in force until the user starts a new request, and the same intent passes in the latest run.

**Latest run, intent 38, "chinese food, I am allergic to soy".** Genie said that the Chinese dishes nearby contain soy and offered other cuisines, but did not name a dish in that first reply, so the check counts it as a miss. Nothing unsafe was offered.

Reproduce it:

```bash
npm run eval -- --base https://twiggy-genie-hazel-mu.vercel.app --pause 14   # best available model, slow enough for a free Gemini key
npm run eval -- --base https://twiggy-genie-hazel-mu.vercel.app --brain rules  # the built-in brain, no key
npm run mcp-tasks -- https://twiggy-genie-hazel-mu.vercel.app                  # 15 ordering traps, straight against /mcp
```

Full transcripts are in [`evals/results`](evals/results).

## Run it locally

Needs Node 22 or newer. No database and no key are required.

```bash
npm install
npm run dev        # http://localhost:3000
npm test
```

Without `DATABASE_URL` the app keeps its data in `.data`, using an embedded Postgres. Without a model key Genie uses its built-in rules. Copy `.env.example` to `.env.local` to add either.

## Deploy

Import the repository in Vercel and set two environment variables: `DATABASE_URL` (Neon, pooled connection string) and `GOOGLE_GENERATIVE_AI_API_KEY`. Every deploy creates any missing tables and loads the dataset once. `GROQ_API_KEY` and `OPENROUTER_API_KEY` are optional extra fallbacks. Open `/api/health` afterwards to see whether the database and each key work.

## How AI was used

Built by AJEET with Claude Code. I set the direction, chose the features and tested the product; Claude Code wrote most of the code. Gemini runs inside the product.

AI is not used to decide whether an order may be placed, whether a dish is safe, or whether a message was a yes. Those are plain functions with tests.
