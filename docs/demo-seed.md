# Demo MongoDB Seed Guide

This guide covers how to populate the MongoDB collections needed for the introductions demo mode.

## Prerequisites

- MongoDB instance running (local or remote)
- The following environment variables set:
  - `MONGODB_URI` — connection string (e.g. `mongodb://localhost:27017`)
  - `MONGODB_DATABASE` — database name (optional, defaults to `chatbot`)

## Collections

| Collection | Script | Purpose |
|---|---|---|
| `demo_users` | `seed-demo-users.ts` | The 10 demo member profiles |
| `demo_introduction_requests` | `seed-demo-introductions.ts` | Introduction requests submitted by demo users |
| `demo_introductions` | `seed-demo-introductions.ts` | Completed introductions linking pairs of users |

## Running the Seeds

**Always seed users first.** The introduction data references `userId` values defined in the users seed.

```sh
# 1. Seed demo users
MONGODB_URI="mongodb://localhost:27017" MONGODB_DATABASE="chatbot" \
  pnpm tsx scripts/seed-demo-users.ts

# 2. Seed introduction requests and introductions
MONGODB_URI="mongodb://localhost:27017" MONGODB_DATABASE="chatbot" \
  pnpm tsx scripts/seed-demo-introductions.ts
```

Both scripts are **idempotent**: they drop and recreate the collection contents on each run, so re-running is safe.

## What Gets Seeded

### Users (`demo_users`) — 10 profiles

| userId | Name | Industry |
|---|---|---|
| `demo_alice_001` | Alice Johnson | Fintech / Payments |
| `demo_bob_002` | Bob Martinez | Healthcare / Biotech |
| `demo_carol_003` | Carol Chen | AI / Machine Learning |
| `demo_david_004` | David Park | Real Estate / Proptech |
| `demo_elena_005` | Elena Rossi | Sustainability / Climate Tech |
| `demo_frank_006` | Frank Williams | Edtech |
| `demo_grace_007` | Grace Kim | D2C / E-commerce |
| `demo_hector_008` | Hector Gonzalez | Cybersecurity |
| `demo_iris_009` | Iris Nakamura | Media / Creator Economy |
| `demo_james_010` | James O'Brien | Logistics / Supply Chain |

### Requests and Introductions (`seed-demo-introductions.ts`)

Three **fulfilled** requests (each has an introduction made):

| Requester | Looking for | Introduced to |
|---|---|---|
| Alice (fintech) | Impact investor / climate-fintech founder | Elena (climate tech) |
| Bob (healthtech) | AI/ML technical collaborator | Carol (AI/ML CTO) |
| Grace (D2C) | Supply chain / logistics expertise | James (logistics tech) |

Two **open** requests (pending — no introductions made yet):

| Requester | Looking for |
|---|---|
| Hector (cybersecurity) | Enterprise CISOs / security decision-makers |
| Frank (edtech) | School principals / curriculum directors |

This mix lets you demonstrate both the pending queue and the completed-introduction views during a demo.

## Activating Demo Mode

Demo mode is activated in the admin UI via the data-source selector. When active, all introductions operations route to the MongoDB-backed demo repositories instead of the production PostgreSQL database.

No emails are sent in demo mode — the email gateway is replaced with an in-memory preview stub.

## Indexes Created

### `demo_users`

- `{ userId: 1 }` — unique
- `{ name: "text" }` — full-text search
- `{ email: 1 }`

### `demo_introduction_requests`

- `{ requesterUserId: 1 }`
- `{ createdAt: -1 }`

### `demo_introductions`

- `{ requestId: 1 }`
- `{ pairKey: 1 }` — unique, prevents duplicate pairs
- `{ user1Id: 1, user2Id: 1 }`

## Modifying the Seed Data

To change which users exist, edit `scripts/seed-demo-users.ts`.

To change the requests or introductions, edit `scripts/seed-demo-introductions.ts`:

- **`FULFILLED_REQUESTS`** — requests that have a matching introduction and include a stable `seedId`.
- **`OPEN_REQUESTS`** — requests with no introduction yet.
- **`INTRODUCTION_SPECS`** — one entry per fulfilled request, linked by `requestSeedId`.

The `pairKey` field is computed automatically from the two user IDs — do not set it manually.
