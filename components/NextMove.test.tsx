import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { NextMove, type NextMoveItem } from "./NextMove";

const now = new Date("2026-06-26T12:00:00Z");

const item: NextMoveItem = {
  id: "pr-1",
  title: "Fix the thing",
  repo: "acme/web",
  number: 42,
  url: "https://github.com/acme/web/pull/42",
  since: "2026-06-25T12:00:00Z",
  suggestion: { text: "Re-run failed checks", href: "https://github.com/acme/web/pull/42/checks" },
  tone: "danger",
  minutes: 10,
};

const show = (over: Partial<React.ComponentProps<typeof NextMove>> = {}) =>
  render(<NextMove item={item} now={now} position={1} total={3} onSkip={vi.fn()} canSkip={false} {...over} />);

describe("NextMove", () => {
  it("says where it stands in the round, with no budget picker unless asked", () => {
    show();
    expect(screen.getByText(/· 1 of 3$/)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Time you have" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Skip/ })).toBeNull();
  });

  it("offers the time budgets and reports the one picked", () => {
    const onBudget = vi.fn();
    show({ budget: 15, onBudget });
    expect(screen.getByRole("button", { name: "15 min" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Any" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText(/1 of 3 that fit$/)).toBeInTheDocument();
    expect(screen.queryByText(/Nothing fits that/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "1 hour" }));
    expect(onBudget).toHaveBeenCalledWith(60);
  });

  it("says so when nothing fits the budget and this is the longest wait instead", () => {
    show({ budget: 5, onBudget: vi.fn(), fits: false });
    expect(screen.getByText("Nothing fits that — here is the longest wait.")).toBeInTheDocument();
    expect(screen.queryByText(/that fit$/)).toBeNull();
  });

  it("shows a measured size in its colour", () => {
    show({ item: { ...item, size: { label: "~10 min · 84 lines", tone: "warning" } } });
    expect(screen.getByText("~10 min · 84 lines")).toHaveClass("text-warning");
  });

  it("steps past this item on Skip", () => {
    const onSkip = vi.fn();
    show({ canSkip: true, onSkip });
    fireEvent.click(screen.getByRole("button", { name: "Skip →" }));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("sets check names in mono and prose reasons in the body face", () => {
    render(
      <NextMove
        item={{ ...item, reasons: [{ label: "ci/build", mono: true }, { label: "merge conflict" }] }}
        now={now}
        position={1}
        total={1}
        onSkip={vi.fn()}
        canSkip={false}
      />,
    );
    expect(screen.getByText("ci/build")).toHaveClass("font-mono");
    expect(screen.getByText("merge conflict")).not.toHaveClass("font-mono");
  });
});
