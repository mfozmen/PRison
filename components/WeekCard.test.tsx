import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { WeekCard, MergedCard } from "./WeekCard";
import type { MergedFact, ReviewFact } from "@/lib/week";

const now = new Date("2026-06-26T12:00:00Z");
const HOUR = 3_600_000;
const ago = (h: number) => new Date(now.getTime() - h * HOUR).toISOString();

const merged = (over: Partial<MergedFact>): MergedFact => ({
  prId: "pr-1",
  title: "Fix the thing",
  url: "https://github.com/acme/web/pull/42",
  repo: "acme/web",
  number: 42,
  createdAt: ago(30),
  mergedAt: ago(5),
  firstReviewAt: null,
  ...over,
});

const review = (over: Partial<ReviewFact>): ReviewFact => ({
  prId: "pr-9",
  title: "Bump deps",
  url: "https://github.com/acme/api/pull/9",
  repo: "acme/api",
  number: 9,
  author: "bob",
  submittedAt: ago(2),
  waitedMs: 3 * HOUR,
  ...over,
});

describe("WeekCard", () => {
  it("says it is loading before the facts arrive", () => {
    render(<WeekCard facts={null} now={now} error={false} offset={0} />);
    expect(screen.getByText("Loading the week…")).toBeInTheDocument();
  });

  it("says so plainly when the week could not be loaded", () => {
    render(<WeekCard facts={null} now={now} error offset={0} />);
    expect(screen.getByText(/Couldn't load your reviews for the week/)).toBeInTheDocument();
  });

  it("says there were no reviews instead of a grid of zeros", () => {
    render(<WeekCard facts={[]} now={now} error={false} offset={0} />);
    expect(screen.getByText("No reviews in the last two weeks.")).toBeInTheDocument();
  });

  it("names the longest wait and who it was for", () => {
    render(<WeekCard facts={[review({})]} now={now} error={false} offset={0} />);
    expect(screen.getByText("longest you kept someone waiting").previousSibling).toHaveTextContent("3h");
    expect(screen.getByRole("link", { name: "acme/api #9 · @bob" })).toHaveAttribute("href", "https://github.com/acme/api/pull/9");
  });

  /** The big number on the tile with this label. */
  const tile = (label: string) => screen.getByText(label).previousSibling;
  const sub = (label: string) => screen.getByText(label).nextSibling;

  it("compares the week with the one before, without a grade", () => {
    render(
      <WeekCard
        facts={[
          review({}),
          review({ prId: "pr-8", submittedAt: ago(4), waitedMs: HOUR }),
          review({ submittedAt: ago(24 * 8), waitedMs: 9 * HOUR }),
        ]}
        now={now}
        error={false}
        offset={0}
      />,
    );
    expect(tile("median wait before your review")).toHaveTextContent("2h");
    expect(sub("median wait before your review")).toHaveTextContent("was 9h the week before");
    expect(tile("reviews you gave")).toHaveTextContent("2");
    expect(sub("reviews you gave")).toHaveTextContent("1 more than the week before");
    expect(tile("PRs you reviewed")).toHaveTextContent("2");
  });

  it("shows dashes for waits it cannot date, and says the count held", () => {
    render(
      <WeekCard
        facts={[review({ waitedMs: null }), review({ submittedAt: ago(24 * 8), waitedMs: null })]}
        now={now}
        error={false}
        offset={0}
      />,
    );
    expect(tile("median wait before your review")).toHaveTextContent("—");
    expect(sub("median wait before your review")).toBeNull();
    expect(tile("longest you kept someone waiting")).toHaveTextContent("—");
    expect(screen.queryByRole("link")).toBeNull();
    expect(sub("reviews you gave")).toHaveTextContent("same as the week before");
  });

  it("looks at last week when asked, against the week before it", () => {
    render(<WeekCard facts={[review({ submittedAt: ago(24 * 8) })]} now={now} error={false} offset={1} />);
    expect(tile("reviews you gave")).toHaveTextContent("1");
    expect(sub("reviews you gave")).toHaveTextContent("1 more than the week before");
  });
});

describe("MergedCard", () => {
  const tile = (label: string) => screen.getByText(label).previousSibling;
  const sub = (label: string) => screen.getByText(label).nextSibling;

  it("says it is loading, or that it failed", () => {
    const { rerender } = render(<MergedCard facts={null} now={now} error={false} offset={0} />);
    expect(screen.getByText("Loading the week…")).toBeInTheDocument();
    rerender(<MergedCard facts={null} now={now} error offset={0} />);
    expect(screen.getByText(/Couldn't load your merged PRs for the week/)).toBeInTheDocument();
  });

  it("times reviewed merges and raises no warning", () => {
    render(
      <MergedCard
        facts={[merged({ firstReviewAt: ago(25) }), merged({ prId: "pr-0", mergedAt: ago(24 * 8), createdAt: ago(24 * 9) })]}
        now={now}
        error={false}
        offset={0}
      />,
    );
    expect(tile("PRs you merged")).toHaveTextContent("1");
    expect(sub("PRs you merged")).toHaveTextContent("same as the week before");
    expect(tile("median from open to merge")).toHaveTextContent("1d");
    expect(tile("median wait for a first review")).toHaveTextContent("5h");
    expect(tile("merged with no review")).toHaveTextContent("0");
    expect(tile("merged with no review")).not.toHaveClass("text-warning");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows dashes for a week with nothing merged in it", () => {
    render(<MergedCard facts={[merged({ mergedAt: ago(24 * 8) })]} now={now} error={false} offset={0} />);
    expect(tile("PRs you merged")).toHaveTextContent("0");
    expect(sub("PRs you merged")).toHaveTextContent("1 fewer than the week before");
    expect(tile("median from open to merge")).toHaveTextContent("—");
    expect(tile("median wait for a first review")).toHaveTextContent("—");
  });
  it("says there were no merged PRs instead of a grid of zeros", () => {
    render(<MergedCard facts={[]} now={now} error={false} offset={0} />);
    expect(screen.getByText("No merged PRs in the last two weeks.")).toBeInTheDocument();
  });

  it("points at the first PR merged with no review and counts the rest", () => {
    render(
      <MergedCard
        facts={[merged({}), merged({ prId: "pr-2", number: 43, url: "https://github.com/acme/web/pull/43" })]}
        now={now}
        error={false}
        offset={0}
      />,
    );
    expect(tile("merged with no review")).toHaveTextContent("2");
    expect(tile("merged with no review")).toHaveClass("text-warning");
    expect(screen.getByRole("link", { name: "acme/web #42 +1" })).toHaveAttribute("href", "https://github.com/acme/web/pull/42");
  });

  it("names a single unreviewed merge without a count", () => {
    render(<MergedCard facts={[merged({})]} now={now} error={false} offset={0} />);
    expect(screen.getByRole("link", { name: "acme/web #42" })).toBeInTheDocument();
  });
});
