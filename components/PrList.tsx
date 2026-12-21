import React from "react";
import { DisclosureHeader } from "./DisclosureHeader";

export interface PrListProps<T> {
  title: string;
  items: T[];
  emptyMessage: string;
  renderRow: (item: T) => React.ReactNode;
  keyExtractor?: (item: T, index: number) => string | number;
  groupBy?: (item: T) => string;
  groupKeys?: (item: T) => string[];
  groupHref?: (key: string) => string | undefined;
  /** The column's status colour: its dot, and its border when highlighted. */
  tone?: Tone;
  /** One line under the count saying what the queue is. */
  description?: string;
  /** What the count counts ("PRs", "threads") and the head's age, e.g. "oldest 4d". */
  caption?: string;
  /** The column that holds the Next move item. */
  highlighted?: boolean;
  /** Anchor target for the jump links above. */
  id?: string;
  /** Under the rows, inside the fold: the snoozed items of this queue. */
  footer?: React.ReactNode;
  /** Who each item waits on or comes from. Given, a row of name + count chips,
   * most first, filters the rows to one person. */
  people?: (item: T) => string[];
}

export type Tone = "success" | "warning" | "danger" | "accent";

// Spelled out rather than built from the tone, because Tailwind only ships the
// classes it can find written down.
const DOT: Record<Tone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  accent: "bg-accent",
};
// The highlighted column: its tone in the border, a breath of it in the card,
// and in the label, so it reads as "this one" before any title is read.
const HIGHLIGHT: Record<Tone, string> = {
  success: "border-success/40 bg-[color-mix(in_srgb,var(--success)_4%,var(--surface))]",
  warning: "border-warning/40 bg-[color-mix(in_srgb,var(--warning)_4%,var(--surface))]",
  danger: "border-danger/40 bg-[color-mix(in_srgb,var(--danger)_4%,var(--surface))]",
  accent: "border-accent/40 bg-[color-mix(in_srgb,var(--accent)_4%,var(--surface))]",
};
const LABEL: Record<Tone, string> = {
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
  accent: "text-accent",
};

export function PrList<T>({
  title,
  items,
  emptyMessage,
  renderRow,
  keyExtractor = (_item, i) => i,
  groupBy,
  groupKeys,
  groupHref,
  tone,
  description,
  caption,
  highlighted,
  id,
  footer,
  people,
}: PrListProps<T>) {
  // Open, and component state only — never localStorage.
  //
  // These four sections are the product, so a fold that outlived the sitting
  // would be the one bug this dashboard cannot afford: you would open it in the
  // morning to a board silently missing the five PRs waiting on your review,
  // with no memory that you were the one who hid them. Folding is a "not right
  // now" gesture. It survives a refresh anyway, since a poll re-renders rather
  // than remounts, and that is the span worth keeping.
  //
  // The count stays on the header while folded, so nothing about "there are 6
  // of these" is ever hidden — only the rows are.
  const [open, setOpen] = React.useState(true);
  const bodyId = React.useId();
  const [person, setPerson] = React.useState<string | null>(null);
  const [allPeople, setAllPeople] = React.useState(false);

  const counts = React.useMemo(() => {
    if (!people) return [];
    const map = new Map<string, number>();
    items.forEach((item) => new Set(people(item)).forEach((p) => map.set(p, (map.get(p) ?? 0) + 1)));
    return [...map].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [items, people]);
  // A person who has left the list (their review landed) drops the filter
  // rather than leaving an empty card.
  const picked = person !== null && counts.some(([p]) => p === person) ? person : null;
  const shown = React.useMemo(
    () => (picked && people ? items.filter((item) => people(item).includes(picked)) : items),
    [items, people, picked],
  );

  // Build ordered groups when groupBy or groupKeys is provided. groupKeys takes
  // precedence and supports one-to-many placement (an item may appear in
  // multiple groups). Each entry retains the item's original index so default
  // keys stay unique across the full list.
  const groups: Array<{ key: string; entries: Array<{ item: T; index: number }> }> =
    React.useMemo(() => {
      if (groupKeys) {
        const map = new Map<string, Array<{ item: T; index: number }>>();
        shown.forEach((item, index) => {
          const keys = Array.from(new Set(groupKeys(item)));
          keys.forEach((key) => {
            if (!map.has(key)) {
              map.set(key, []);
            }
            map.get(key)!.push({ item, index });
          });
        });
        // Sort: count descending, then alphabetical (A-Z) as tie-break.
        const sortedKeys = Array.from(map.keys()).sort((a, b) => {
          const countDiff = map.get(b)!.length - map.get(a)!.length;
          if (countDiff !== 0) return countDiff;
          return a.localeCompare(b);
        });
        return sortedKeys.map((key) => ({ key, entries: map.get(key)! }));
      }
      if (!groupBy) return [];
      const order: string[] = [];
      const map = new Map<string, Array<{ item: T; index: number }>>();
      shown.forEach((item, index) => {
        const key = groupBy(item);
        if (!map.has(key)) {
          order.push(key);
          map.set(key, []);
        }
        map.get(key)!.push({ item, index });
      });
      return order.map((key) => ({ key, entries: map.get(key)! }));
    }, [shown, groupBy, groupKeys]);

  return (
    // tabIndex makes the section a focus target, which is what turns a jump
    // link into a real one: the browser moves the caret here too, so the next
    // Tab continues inside the section instead of back at the top of the page.
    // scroll-mt keeps the header off the very edge of the viewport.
    <section
      id={id}
      tabIndex={-1}
      data-highlighted={highlighted || undefined}
      className={`flex scroll-mt-4 flex-col gap-4 rounded-[20px] border p-6 focus:outline-none ${
        highlighted && tone ? HIGHLIGHT[tone] : "border-border bg-surface"
      }`}
    >
      <DisclosureHeader
        open={open}
        onToggle={() => setOpen((v) => !v)}
        title={title}
        controls={bodyId}
        titleClassName={highlighted && tone ? LABEL[tone] : undefined}
        leading={tone && <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${DOT[tone]}`} />}
      />
      <div className="-mt-2 flex items-baseline gap-2">
        <span
          data-testid="count-badge"
          className="text-[56px] font-bold leading-none tracking-[-0.04em] text-foreground"
        >
          {items.length}
        </span>
        {caption && <span className="text-sm text-muted">{caption}</span>}
      </div>
      {description && <p className="text-sm leading-normal text-muted">{description}</p>}
      {open && (
        <div id={bodyId} className="flex flex-col">
          {counts.length > 1 && (
            <PeopleChips counts={counts} picked={picked} all={allPeople} onAll={() => setAllPeople(true)}
              onPick={(p) => setPerson(picked === p ? null : p)} label={`Filter ${title} by person`} />
          )}
          {items.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted">
              {emptyMessage}
            </p>
          ) : (groupBy || groupKeys) ? (
            <div className="flex flex-col">
              {groups.map(({ key, entries }) => (
                <PrGroup
                  key={key}
                  groupKey={key}
                  count={entries.length}
                  href={groupHref?.(key)}
                >
                  {entries.map(({ item, index }) => (
                    <li key={keyExtractor(item, index)}>{renderRow(item)}</li>
                  ))}
                </PrGroup>
              ))}
            </div>
          ) : (
            <ul className="flex flex-col divide-y divide-border border-t border-border">
              {shown.map((item, i) => (
                <li key={keyExtractor(item, i)}>{renderRow(item)}</li>
              ))}
            </ul>
          )}
          {footer}
        </div>
      )}
    </section>
  );
}

// Shortcut: the first four only, the rest behind "+N", so a narrow column keeps one line.
const CHIPS_SHOWN = 4;

function PeopleChips({ counts, picked, all, onAll, onPick, label }: {
  counts: Array<[string, number]>;
  picked: string | null;
  all: boolean;
  onAll: () => void;
  onPick: (person: string) => void;
  label: string;
}) {
  const top = counts[0][1];
  // The picked chip stays visible even when it sits past the fold.
  const visible = all ? counts : counts.filter(([p], i) => i < CHIPS_SHOWN || p === picked);
  const hidden = counts.length - visible.length;
  return (
    <div role="group" aria-label={label} className="mb-3 flex flex-wrap items-center gap-2">
      {visible.map(([p, n]) => {
        const on = picked === p;
        return (
          <button
            key={p}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(p)}
            className={`min-h-8 cursor-pointer rounded-full border px-3 text-[13px] focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none ${
              on
                ? "border-foreground bg-foreground text-background"
                : `bg-background text-foreground hover:border-muted ${n === top && counts[1][1] < top ? "border-warning" : "border-border"}`
            }`}
          >
            @{p} <b className="font-bold">{n}</b>
          </button>
        );
      })}
      {hidden > 0 && (
        <button
          type="button"
          onClick={onAll}
          aria-label={`Show ${hidden} more`}
          className="min-h-8 cursor-pointer rounded-full border border-border bg-background px-3 text-[13px] text-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
        >
          +{hidden}
        </button>
      )}
    </div>
  );
}

// One group, owning its own fold.
//
// The fold lives here rather than in a set of keys upstairs so that React's own
// reconciliation does the forgetting: this element is keyed by the group key, so
// a group that stops existing unmounts and takes its fold with it. That matters
// because the alternative is a trap — fold acme/api away, its last stuck PR
// clears, a new one lands tomorrow, and the group comes back already folded,
// hiding work nobody chose to hide. It is also what keeps the two grouping modes
// out of each other's namespace: switching repo <-> check replaces every key, so
// every group is new and open.
//
// Not localStorage, for the same reason: this is a "not right now" gesture, not a
// preference. It survives polls, which re-render rather than remount, and that is
// the span that matters.
function PrGroup({
  groupKey,
  count,
  href,
  children,
}: {
  groupKey: string;
  count: number;
  href?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(true);
  const panelId = React.useId();
  // Only a repo (the groups that link to GitHub) splits into owner/name; a
  // check such as "ci/lint" stays whole.
  const slash = href ? groupKey.lastIndexOf("/") : -1;
  return (
    <div>
      <div
        className="mt-3 flex min-h-10 items-center gap-2.5 rounded-[10px] bg-background px-3"
        data-testid="group-header"
      >
        {/* The name and the count sit inside the toggle so the target
            is the width of the header rather than a 12px chevron. The
            GitHub link cannot: an anchor inside a button is invalid,
            and it has its own job, so it follows as its own control. */}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md text-left text-foreground transition-colors hover:text-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <svg
            aria-hidden="true"
            className={`shrink-0 text-muted transition-transform ${open ? "rotate-90" : ""}`}
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path d="M4 2.5 8 6l-4 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {/* In its own case and monospace, so a repo never reads as a section label;
              the owner steps back and the name carries it. */}
          <span className="min-w-0 truncate font-mono text-[13px] leading-[normal]">
            {slash > 0 && <span className="text-muted">{groupKey.slice(0, slash + 1)}</span>}
            <span className="font-semibold">{groupKey.slice(slash + 1)}</span>
          </span>
          <span className="ml-auto min-w-[22px] shrink-0 rounded-full bg-foreground px-[7px] py-0.5 text-center text-xs leading-[normal] font-bold tabular-nums text-background">
            {count}
          </span>
        </button>
        {href && (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${groupKey} on GitHub`}
            className="shrink-0 text-muted hover:text-accent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-sm"
          >
            <svg
              aria-hidden="true"
              className="block shrink-0"
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M3.5 3H2a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V8.5M7 1h4m0 0v4m0-4L5 7"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </a>
        )}
      </div>
      {/* Unmounted rather than hidden: a collapsed group's rows are
          not "on screen but invisible", and leaving them in the tree
          would keep them reachable by find-in-page and by every count
          that walks the DOM. */}
      {open && (
        <ul id={panelId} className="flex flex-col divide-y divide-border pl-4">
          {children}
        </ul>
      )}
    </div>
  );
}
