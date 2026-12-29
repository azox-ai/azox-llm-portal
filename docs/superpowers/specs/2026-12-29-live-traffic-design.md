# Live Traffic page: design

Approved in chat by anhth2 on 2026-12-29 (approach and interface).
The interface reference is the mockup delivered in that chat. It holds a snapshot of real traffic, so it is
not stored here: this repository is public. Its quota values and LocalAI split per GPU host are samples, and
its fixed node names must not be copied into the code.

## Why

An admin must be able to answer three questions without querying databases:

1. Is traffic stable over 1m, 10m, 30m, 1h, 3h, 8h, 24h, 3d, 7d and 30d? The minute periods exclude the current partial minute.
2. How loaded is each provider (9Router, OmniRoute, OpenRouter, Anthropic, GreenNode and others)?
3. How loaded is each account (Codex, Claude, Grok)?

## Goals

- A `Traffic` tab, admin only, that shows the gateway map with success, failure and tokens per node.
- Every period opens quickly, 30d included.
- **Accounts and providers appear from data. Adding one needs no code change and no rebuild.**

## Non-goals

- Changing routing, keys or accounts from this page.
- Alerts by mail or chat, cost reports, per-user reports.
- New network connections, or any change on the GPU hosts.

It fails its purpose if it slows the production databases, exposes credentials, prompts or account
e-mails, or shows an unknown number as zero.

## Approaches

| | Trade-off |
|---|---|
| **1. Portal collects aggregates every minute into its own SQLite (chosen)** | Fast for every period and keeps history. Needs a read path in each source. |
| 2. Query every source on each page load | Less code. A test query covering up to 30 days took 10 s and loads production databases. |
| 3. Prometheus and Grafana | Strong charts. Two more services, no past history, not native to the Portal. |

9decision agreed with approach 1: `e88d619c-0bee-4770-87e0-cf45ff9342cd`, provider quyet, confidence 0.89.

## Nodes come from data

There is no fixed list of accounts or providers in the page or the collector.

| Change | What happens | Code change |
|---|---|---|
| Claude or Codex account added to 9Router or OmniRoute | The router reports its connection list and usage per connection. The account appears under that router on the next collection, before its first request. | No |
| Account removed or turned off | Past traffic stays under its last known name. State shows `Off now`. | No |
| Provider connected directly to Zerouter | LiteLLM records the upstream of each request. An upstream that is not a known tool becomes its own node directly under Zerouter. | No |
| Same provider reached both directly and through a router | Two places on the map, one row in `Load by provider`. | No |
| Another router or model server with accounts inside | It appears as one node with totals. Showing what is inside it needs a new reader. | Yes, for the inside only |
| New account type with quota | Load appears. Quota needs a reader for that provider. | Yes, for quota only |

Rules:

- LiteLLM node key: host of `api_base`, without the port; if empty, `custom_llm_provider` for successful rows
  and "failed before reaching a tool" for failed rows. (Corrected 2026-12-29: the deployment table stores no
  `api_base`, so a lookup through `model_id` is not possible.)
- Friendly names come from a small lookup by host or provider id. An unknown one shows its host name, so
  a missing name never hides traffic.
- Direct providers are split by model, not by API key: LiteLLM stores the deployment, not the upstream key.
- Router account key: router plus connection id. Portal accounts use the Portal id, so one account in two
  routers is one row in `Load by account`. Accounts not managed by the Portal are listed without quota.
- The router sends a label without the e-mail address. If the name is an e-mail, the label is provider plus
  a short connection id.
- Changed 2026-12-29 on request: a Portal account is shown by the name it has on the `Providers` page, which is
  usually its e-mail, with the provider beside it. The name comes from the Portal database, not from a router.

## Data

| Source | Read path | Gives | Limit |
|---|---|---|---|
| LiteLLM | A new read-only role that may select only the safe columns of the spend log: no prompts, keys or users | Success, failure, tokens, duration per upstream and model | New credential, needs approval |
| 9Router | New read-only internal endpoint behind the existing Portal sync token | Connections, usage per connection | History since 2026-12-17. Failures per account are not stored today; a small change adds counters, from that day on. The page shows the failures it has, says since when they are counted, and judges status only on the time from then on |
| OmniRoute | Same kind of endpoint | Connections, success, failure, tokens | 30 days |
| GPUStack | Its access log, mounted read-only | Requests per GPU host | Since 2026-12-28; test calls must be excluded |
| vLLM | `/metrics` on the two existing addresses | Totals per GPU host; LocalAI is the total minus GPUStack | Counters only, reset on restart |

Storage in the Portal SQLite: one table of buckets keyed by time, node and model, with success, failure,
tokens in, tokens out, cache read, cache write and total duration. Cache write is null when the source did not
report it. Reasoning is the sum of what was reported, null when nothing was. Adding these columns makes both routers be read again in full once. One-minute buckets for 48 hours, hourly buckets
for 31 days. Each run re-reads the last 30 minutes and replaces those buckets, because a request is written
when it ends, not when it starts, and the longest one in a week took 15 min 08 s. First run backfills what each source still has.

If a source cannot be read, the others continue. Its node shows the time of the last good reading, never zero.

## Page

- Seven period cards with success rate and state; models above 5% failures; map; detail of the selected node;
  load by provider; below it, load by account with quota from the existing quota service.
- Both load tables: Token In, Token Out, Cache Read, Cache Write, Uncached In, Reasoning, Total, Cache Rate. Token In already includes
  cache read and cache write in both routers, so Total = In + Out and Cache Rate = Cache Read / Token In.
  A cache number is shown only when at least 95% of the input tokens came with one; otherwise `no data`.
  Uncached In = Token In - Cache Read - Cache Write, shown only when both are. Reasoning is part of Token Out.
  9Router records it only for streamed Responses calls and never for Claude, so it can be too low; the page says so.
- The big nodes of the map show only Total Token and Cache Rate alongside success and failure counts. Requests come from the LiteLLM log; the tokens of 9Router and OmniRoute
  are the ones the router counted itself, because the LiteLLM columns the Portal may read hold no cache or reasoning. Zerouter shows
  the sum of its tools. A router that was not read in the period falls back to the LiteLLM input and output.
- Load by account starts with the provider's mark and has a switch per Portal account, using the same endpoint as the Providers
  page. An account that exists only in a router has no switch. If a router does not take the change, a message says so.
- State: stable under 1% failed, watch from 1% to 5%, failing from 5%. Under 20 requests: low traffic.
- "Failing now": at least 3 failures and 5% failed in the last 30 minutes.
- Drawn with the existing vanilla JavaScript and SVG. No chart library, no CSP change. Refreshes every minute.
- One JSON endpoint per period, admin session required.

## Tests

- Unit: bucket replacement, late rows, period edges, state thresholds, counter reset, node key rules.
- **An unseen account and an unseen direct provider in the input appear in the output with no code or
  configuration change.**
- A failed source does not produce zeros. Responses carry no token, prompt or key, and no e-mail sent by a router.
- Non-admin gets 403. Page totals match a direct query of each source for the same period.

## Separate approvals before going live

1. Read-only LiteLLM role with column grants.
2. Deploy of Portal, including the read-only log mount.
3. Deploy of the 9Router and OmniRoute changes.

## Decided while planning

- Column grants replace the view: a view blocks LiteLLM from changing a column type at upgrade.
  9decision `e248b03f-8bbc-45c4-a57c-f5f0f881d536`, provider quyet, confidence 0.95.
- 9Router: PR into `master`, plus the same change on the running 0.6.1 line, so this deploy does not also
  upgrade 9Router. Same decision, confidence 0.98.
- A request the client cancelled (499) is neither success nor failure of an account.
- Charts leave a gap, not zero, for time a source did not cover.

- The Zerouter numbers come from LiteLLM's request log, which skips a request whose response id it already
  has. OmniRoute sent one shared id at the start of every slow chat stream, so slow requests are missing from
  the log. OmniRoute gets its own fix: one id per stream. 9decision `5048da41-7a5f-4f4f-9591-49154e1ef4d5`,
  provider quyet, confidence 0.97. Rows already lost cannot be restored: periods that reach back before that
  fix show too few successes and tokens, and a failure rate that is too high.
- A node that counted at least 2% and 20 successes more than Zerouter logged says so under its numbers.
- A failure a router records without an account is one number under that router, not a removed account.

## Left to the builder

Table and endpoint names, collector module layout, exact label lookup, order of work.
