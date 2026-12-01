import { describe, it, expect, vi } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import { AwaitingDetail } from "./AwaitingDetail";
import type { AwaitingPr, Reviewer } from "@/lib/types";

const now = new Date("2026-06-26T12:00:00Z");

const pr = (reviewers: Reviewer[]): AwaitingPr => ({
  id: "pr-1",
  title: "Fix the thing",
  url: "https://github.com/acme/web/pull/42",
  number: 42,
  repo: "acme/web",
  isDraft: false,
  waitingSince: "2026-06-25T12:00:00Z",
  reviewers,
});

const reviewer = (over: Partial<Reviewer>): Reviewer => ({
  name: "alice",
  team: false,
  state: "requested",
  since: "2026-06-26T09:00:00Z",
  ...over,
});

/** The state line next to one reviewer's name. */
function stateOf(name: string) {
  const row = screen.getByText(`@${name}`).closest("li") as HTMLElement;
  return within(row).getByText((_, el) => el?.tagName === "SPAN" && el.className.startsWith("text-xs "));
}

describe("AwaitingDetail", () => {
  it("says where each reviewer stands, in the board's colours", () => {
    render(
      <AwaitingDetail
        pr={pr([
          reviewer({ name: "alice", state: "requested" }),
          reviewer({ name: "bob", state: "changes" }),
          reviewer({ name: "carol", state: "changes", pushedSince: true }),
          reviewer({ name: "dave", state: "approved" }),
          reviewer({ name: "erin", state: "commented" }),
        ])}
        now={now}
        copied={false}
        onCopy={vi.fn()}
      />,
    );
    expect(stateOf("alice")).toHaveTextContent("no review yet · 3h");
    expect(stateOf("alice")).toHaveClass("text-warning");
    expect(stateOf("bob")).toHaveTextContent(/^asked for changes$/);
    expect(stateOf("bob")).toHaveClass("text-danger");
    expect(stateOf("carol")).toHaveTextContent("asked for changes · you've pushed since");
    expect(stateOf("carol")).toHaveClass("text-accent");
    expect(stateOf("dave")).toHaveTextContent("approved");
    expect(stateOf("dave")).toHaveClass("text-success");
    expect(stateOf("erin")).toHaveTextContent("commented, no verdict");
    expect(stateOf("erin")).toHaveClass("text-muted");
  });

  it("shows a team by its slug's initial and its full name", () => {
    render(
      <AwaitingDetail pr={pr([reviewer({ name: "acme/frontend", team: true })])} now={now} copied={false} onCopy={vi.fn()} />,
    );
    const row = screen.getByText("@acme/frontend").closest("li") as HTMLElement;
    expect(row.querySelector("[aria-hidden='true']")).toHaveTextContent(/^f$/);
  });

  it("copies the reminder and says so once it is on the clipboard", () => {
    const onCopy = vi.fn();
    const { rerender } = render(
      <AwaitingDetail pr={pr([reviewer({})])} now={now} copied={false} onCopy={onCopy} />,
    );
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole("button", { name: "Copy reminder" }));
    expect(onCopy).toHaveBeenCalledTimes(1);
    rerender(<AwaitingDetail pr={pr([reviewer({})])} now={now} copied onCopy={onCopy} />);
    expect(screen.getByRole("status")).toHaveTextContent("Copied — paste it where your team talks");
  });
});
