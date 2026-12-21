# PRison

[![CI](https://github.com/mfozmen/PRison/actions/workflows/ci.yml/badge.svg)](https://github.com/mfozmen/PRison/actions/workflows/ci.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=mfozmen_PRison&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=mfozmen_PRison)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=mfozmen_PRison&metric=coverage)](https://sonarcloud.io/summary/new_code?id=mfozmen_PRison)
[![Docker Pulls](https://img.shields.io/docker/pulls/mfozmen/prison)](https://hub.docker.com/r/mfozmen/prison)
[![npm](https://img.shields.io/npm/v/@mfozmen/prison)](https://www.npmjs.com/package/@mfozmen/prison)
[![npm downloads](https://img.shields.io/npm/dm/@mfozmen/prison)](https://www.npmjs.com/package/@mfozmen/prison)

A read-only GitHub dashboard for the pull requests waiting on you, and on the
people you are waiting on — and for how long. It runs on your own machine, reads
your personal account and every organization you can access, and never writes
anything back to GitHub.

**[What it shows](#what-it-shows)** ·
**[Features](#features)** ·
**[Getting started](#getting-started)** ·
**[Settings](#settings)** ·
**[Controls](#controls)** ·
**[Docs](#documentation)**

![The PRison dashboard in dark mode. A Next move card on top points at a review a teammate is blocked on, 2d and slowing, with an I have choice of 5 min, 15 min, 1 hour or Any, a Review to unblock alice button and Skip. Under it, 12 things want you sits beside grouping and draft toggles, a search box and Refresh. The board is in two sections. Others' PRs comes first: Waiting on your review, with a chip per author and how many of their PRs you hold, and a size chip like ~15 min · 84 lines · 3 files on each row, beside Replies on their PRs. Your PRs follows, in stage order, each of its rows saying who approved it or No approvals yet: Stuck on checks, where a row can say 1 comment waits on your reply; Comments on your PRs, marking a comment whose PR is stuck; Waiting on others, with a chip per reviewer and how many of your PRs they hold, the one holding the most outlined, and where each PR lists its reviewers and where they stand, with a Copy reminder button; and Ready to merge last. Every row has a moon to snooze it. Below, Insights is split the same way under one This week / Last week picker: Your reviewing with its tiles and a bar per day, and Your merged PRs (PRs merged, median open to merge, median wait for a first review, merged with no review). At the foot, History holds the folded Recently reviewed and Recently merged / closed panels](docs/screenshot.png)

## What it shows

Two sections, by whose PR it is, with a **[Next move](#next-move)** card above
them pointing at the one thing to do first. Teammates' PRs come first: a review
or reply you owe holds up someone else's work. Oldest first within each column.

| | Column | What's in it |
| --- | --- | --- |
| **Others' PRs** | **Waiting on your review** | A teammate is blocked on you; each row has a rough [review time](#next-move). |
| | **Replies on their PRs** | You left a review comment on their PR and they answered, or someone @-mentioned you on a PR you don't review. [More](#comments-and-reviews) |
| **Your PRs** | **Stuck on checks** | Held back by CI, a conflict or a branch rule, with the reason on each row. |
| | **Comments on your PRs** | Review comments on your PRs where the last word isn't yours. [More](#comments-and-reviews) |
| | **Waiting on others** | Waiting on somebody else's review: who, and how long. [More](#waiting-on-others) |
| | **Ready to merge** | Green and mergeable. An out-of-date branch still counts, with **Needs update**. |

Your PRs in Stuck and Ready say who approved them (**Approved by @alice**) or
**No approvals yet**. A PR is only ever in one column.

Underneath, **[Insights](#looking-back)** and **History**, split the same way.

## Features

### Next move

The card on top points at the longest wait on a teammate's PR — a review, or a
reply on a thread you started there — and only when none is left, the longest
wait on your own. It says why, and puts its one action a click away.

- **Pace.** The time block reads **moving** under a day, **slowing** up to
  three, **stalled** after.
- **Skip** steps to the next oldest ("2 of 12").
- **I have 5 min / 15 min / 1 hour / Any.** It picks the longest wait that
  *fits* the time you have. Each review gets a rough time from its diff —
  `~15 min · 84 lines · 3 files` — on the card and on its row. **Any** is the
  longest wait first.

### Waiting on others

Your PRs that wait on a reviewer. Each row names its reviewers and where each
one stands — **no review yet**, **commented, no verdict**, **asked for changes ·
you've pushed since**, **approved** — and how long it has been.

**Copy reminder** puts a short, polite nudge on your clipboard. PRison never
posts it.

Above the rows, one chip per reviewer says how many of your PRs they hold, most
first, so you know who to talk to first. **Waiting on your review** has the same
row per author, for the PRs you hold. Click a chip to show only that person's
PRs; click it again for all.

A stuck PR whose only blocker is a review moves here. These PRs are not counted
in "N things want you", since the move isn't yours.

### Comments and reviews

- **An inline thread waits on you** when it is unresolved and its last comment
  isn't yours. A question left in the body of a review waits until you write
  in the PR conversation after it. A bot's review (Copilot's summary) also
  clears once every inline thread it opened is resolved or has your reply last.
  Rows say which kind they are, because the two are answered in different
  places, and open the comment itself.
- **A reaction or Mark as seen** dismisses a thread until someone replies.
- **Bots** write most review comments, so they stay hidden unless you turn
  them on. A bot's plain PR comment (release notes, coverage) is never a row.
- **Split by whose PR it is.** Answers on threads you started on a teammate's
  PR sit under Others' PRs, and so do comments that @-mention you on a PR you
  neither wrote nor reviewed; comments on your own PRs sit under Your PRs.
- **Comments and stuck PRs point at each other.** A stuck row says **2 comments
  wait on your reply** and jumps to them; a comment on a stuck PR is marked
  **PR stuck**.

### Checks: tracked and ignored

- **Tracked checks → Awaiting.** GitHub hides "expected" required checks (a
  manual `qa/smoke`, say) from non-admins. Name the checks you care about, per
  owner or per repo, and PRison shows **⏳ Awaiting: name** until they report.
  Tick **Required** and the check holds the PR out of _Ready to merge_.
- **Ignored checks.** Right-click a check's chip and choose **Ignore this
  check**: it stays on the card, muted, but stops holding the PR back.

### Snooze and wait limits

- **Snooze.** The moon on every row puts it off until **tomorrow 9:00**,
  **Monday 9:00**, or **until it changes** — a new commit, a re-request, a
  reply. Snoozed rows wait folded at the foot of the column with a **Wake**
  button.
- **Wait limits.** Say how long each queue may wait — a review 24 hours, a
  reply 8 — and every row gets a bar filling toward it, then **Due in 6h** and
  **Late · 1d over**. Off until you set one, in **Settings → Limits**.

Both live in this browser and cost nothing from GitHub.

### Staying up to date

- **Auto refresh (opt-in)** every 5, 15 or 30 minutes, or hourly, while a
  PRison tab is open. It says what *moved*: approved, a conflict, checks went
  red, changes requested, a review asked of you, a reply, merged.
- **Activity feed** behind the bell, with an unseen count (also in the tab
  title); the last 100 events survive a reload. What moved while no tab was
  open shows there on the next load.
- **Desktop notifications (opt-in)** for changes while you're on another tab.
  Each kind of event can notify, go to the feed only, or be off; a red check
  and an update on a PR you reviewed go to the feed only by default.
- On a Mac, the [menu bar](#then-put-it-in-the-menu-bar-macos) keeps an unread
  count.

### Looking back

- **Insights**: your reviewing (median wait for your review, reviews given, the
  longest wait) and your merged PRs (count, median open to merge and to a first
  review, merged with **no review**), each with a bar per day. One **This week /
  Last week** picker drives both. They ask GitHub at most twice a day.
- **History**: **Recently reviewed** — PRs you reviewed, with your verdict and
  **Updated since** when the author pushed after it — and **Recently merged /
  closed**.

### GitHub's API budget

GitHub's hourly allowance is shared with anything else signed in as you.
**Settings → Auto refresh** shows what the last refresh cost and what is left;
the board warns before it runs out, and says when a spent budget comes back.
When GitHub drops part of a response, a banner says so.

### Fourteen themes

Each with a light and a dark ground: **Default**, **Aurora**, **İznik**,
**Cyanotype**, **Coral**, **Saffron**, **Lichen**, **Reflectivity**, **Lilac**,
**Olive**, **Acid Pop**, **Terracotta**, **Moss & Rose** and **Bordeaux**, all
held to WCAG AA. See [docs/DESIGN.md](docs/DESIGN.md).

## Getting started

PRison runs on **your own machine** — no third-party app to approve.

> [!WARNING]
> Sign-in mints a session from the host's GitHub credentials (your `gh` CLI token
> or a `GITHUB_TOKEN`). Do NOT expose a `gh`-authenticated or
> `GITHUB_TOKEN`-configured instance on a reachable network without adding your
> own access control. **Sign Out** clears your session cookie; it cannot revoke
> the host's credentials.

### Run with Node — one command

With [Node.js](https://nodejs.org) 20 or newer:

```sh
npx @mfozmen/prison@latest
```

It starts PRison on http://127.0.0.1:7747 (this machine only) and opens it in
your browser. Signed in to the [GitHub CLI](https://cli.github.com)? You're
signed in to PRison too; otherwise it asks for a
[token](#no-github-cli-paste-a-token). Ctrl+C stops it.

- Its secret and settings live in `~/.config/prison` (`%APPDATA%\prison` on
  Windows), so a restart keeps you signed in.
- `@latest` makes a restart an upgrade.
- `--port 8000` picks another port; `--no-open` leaves the browser alone;
  `--help` lists it all.

### Run with Docker

```sh
docker run -p 7747:7747 -v prison-data:/data -e GITHUB_TOKEN="$(gh auth token)" mfozmen/prison
```

Or build it from a checkout:

```sh
GITHUB_TOKEN="$(gh auth token)" docker compose up --build
```

Then open http://localhost:7747.

- `AUTH_SECRET` is generated and kept in the `prison-data` volume. Images are
  published for `linux/amd64` and `linux/arm64`.
- Passing your `gh` token signs you in automatically, which SSO-restricted orgs
  need. It rotates, so re-run when it expires. Without `GITHUB_TOKEN`,
  [paste a token](#no-github-cli-paste-a-token).

### Then put it in the menu bar (macOS)

`extras/menubar/prison.1m.py` is a [SwiftBar](https://swiftbar.app) (or xbar)
plugin that puts an **unread count** in the menu bar.

![The macOS menu bar with the PRison plugin clicked open. In the bar, the PRison icon and the number 2. The menu below lists Unread (2) and Mark all read, then the live totals — Ready to merge 2, Waiting on your review 2, Comments awaiting reply 3, Stuck on checks 4 — each opening a submenu of its own PRs, then Open PRison and Refresh now](docs/menubar.png)

```sh
brew install --cask swiftbar && mkdir -p ~/SwiftBar && cp extras/menubar/prison.1m.py ~/SwiftBar/ && chmod +x ~/SwiftBar/prison.1m.py
```

It reads the PRison you just started, with no token or configuration. See
[extras/menubar/README.md](extras/menubar/README.md).

### Run locally (development)

```sh
npm install && npm run dev
```

Then open http://localhost:7747 and click **Sign in with GitHub CLI**.
`AUTH_SECRET` is written to `.env.local` on the first run.

Port taken? `npm run dev -- -p 8000` (or `docker run -p 8000:7747 …`), and set
the menu bar plugin's `PRISON_URL` to match.

### No GitHub CLI? Paste a token

1. Go to [github.com/settings/tokens](https://github.com/settings/tokens/new?scopes=read:org,repo&description=PRison) → **Generate new token (classic)**.
2. Select **`read:org`** and **`repo`**, generate, and paste it into PRison.

> [!NOTE]
> For SAML SSO orgs, click **Configure SSO** on the token and **Authorize** it.
> Some orgs forbid classic tokens; there the GitHub CLI is the only way in.

## Settings

The sliders icon opens Settings: six tabs and a search box over all of them.
`/` jumps to it, Esc clears it.

| Tab | What's in it |
| --- | --- |
| **Comments** | Show bot comments; hide comments you reacted to or marked as seen. |
| **Auto refresh** | On or off, how often, notification permission, what each kind of event does, and what a refresh costs. |
| **Checks** | One owner/repo picker over **Tracked** and **Ignored** checks. |
| **Limits** | How long each queue may wait before it shows as late. |
| **Appearance** | The fourteen themes, each previewed in its real colours. |
| **About** | Version, links, **Check for updates**, and **Tell me when a newer version is out** (once a day, without your token). |

## Controls

**Header**, left to right:

| Control | What it does |
| --- | --- |
| **Switcher** | Scope to everything, your personal account, or one organization. |
| **Repository** | Narrow to a single repository. The scope narrows the GitHub search itself. |
| **Bell** | Opens the activity feed and marks it read. |
| **Sliders** | Opens [Settings](#settings). |
| **Sun / moon** | Flips the theme between light and dark. |
| **Sign Out** | Clears your session. |

**Board:**

| Control | What it does |
| --- | --- |
| **I have … / Skip** | On the Next move: fit the time you have, or step to the next oldest. |
| **By queue / repo / check** | Groups rows inside each column; group headers fold. |
| **All / Only drafts / No drafts** | Filters by draft state. |
| **Search** | Narrows every list to rows matching all your terms — title, repo, number, author, reviewer, comment text, file path, failing check names. `/` jumps to it, Esc clears it. |
| **Refresh** · **Updated Xm ago** | Re-fetches without a reload, and says how fresh the data is. |
| **Section headers** | Fold a section or column. Sections stay folded across reloads and show their total. |

**On a row:**

| Control | What it does |
| --- | --- |
| **Title** or **suggested action** | Opens it on GitHub; a comment opens on its thread. |
| **Moon** | [Snooze](#snooze-and-wait-limits) until tomorrow, Monday, or until it changes. |
| **Eye** | Mark a comment as seen until someone replies. |
| **Check chip** | Right-click (or click) to ignore or un-ignore that check. |
| **Copy reminder** | On Waiting on others: a polite nudge for your clipboard. |

## Documentation

- [CONTRIBUTING.md](CONTRIBUTING.md) — conventions, tests, and CI setup
- [RELEASING.md](RELEASING.md) — how to cut a release, and how to roll one back
- [docs/DESIGN.md](docs/DESIGN.md) — design system and themes
- [docs/UI-AUDIT.md](docs/UI-AUDIT.md) — UI/UX audit notes

Licensed under [MIT](LICENSE).
