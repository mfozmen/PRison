import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { PrList } from "./PrList";

describe("PrList", () => {
  it("shows emptyMessage when items is empty", () => {
    render(
      <PrList
        title="Stuck PRs"
        items={[]}
        emptyMessage="No stuck PRs right now."
        renderRow={() => <div />}
      />,
    );
    expect(screen.getByText("No stuck PRs right now.")).toBeInTheDocument();
  });

  it("renders the correct number of rows when items are provided", () => {
    const items = ["alpha", "beta", "gamma"];
    render(
      <PrList
        title="Stuck PRs"
        items={items}
        emptyMessage="No stuck PRs right now."
        renderRow={(item) => <div key={item} data-testid="row">{item}</div>}
      />,
    );
    expect(screen.getAllByTestId("row")).toHaveLength(3);
  });

  it("uses keyExtractor when provided", () => {
    const items = ["alpha", "beta", "gamma"];
    render(
      <PrList
        title="Stuck PRs"
        items={items}
        emptyMessage="No stuck PRs right now."
        renderRow={(item) => <div data-testid="row">{item}</div>}
        keyExtractor={(item) => item}
      />,
    );
    expect(screen.getAllByTestId("row")).toHaveLength(3);
    expect(screen.getByText("alpha")).toBeInTheDocument();
    expect(screen.getByText("beta")).toBeInTheDocument();
    expect(screen.getByText("gamma")).toBeInTheDocument();
  });
});

describe("PrList groupBy", () => {
  type Item = { repo: string; name: string };

  const items: Item[] = [
    { repo: "acme/alpha", name: "PR-1" },
    { repo: "acme/alpha", name: "PR-2" },
    { repo: "acme/beta", name: "PR-3" },
    { repo: "acme/gamma", name: "PR-4" },
    { repo: "acme/beta", name: "PR-5" },
  ];

  it("renders subheaders with correct group names", () => {
    render(
      <PrList
        title="All PRs"
        items={items}
        emptyMessage="No PRs."
        renderRow={(item) => <div data-testid="row">{item.name}</div>}
        groupBy={(item) => item.repo}
      />,
    );
    const headers = screen.getAllByTestId("group-header");
    const headerTexts = headers.map((h) => h.textContent);
    expect(headerTexts.some((t) => t?.includes("acme/alpha"))).toBe(true);
    expect(headerTexts.some((t) => t?.includes("acme/beta"))).toBe(true);
    expect(headerTexts.some((t) => t?.includes("acme/gamma"))).toBe(true);
  });

  it("renders the correct count per group in the subheader", () => {
    render(
      <PrList
        title="All PRs"
        items={items}
        emptyMessage="No PRs."
        renderRow={(item) => <div data-testid="row">{item.name}</div>}
        groupBy={(item) => item.repo}
      />,
    );
    // acme/alpha: 2, acme/beta: 2, acme/gamma: 1
    const headers = screen.getAllByTestId("group-header");
    const alphaHeader = headers.find((h) =>
      h.textContent?.includes("acme/alpha"),
    );
    const betaHeader = headers.find((h) =>
      h.textContent?.includes("acme/beta"),
    );
    const gammaHeader = headers.find((h) =>
      h.textContent?.includes("acme/gamma"),
    );
    expect(alphaHeader?.textContent).toContain("2");
    expect(betaHeader?.textContent).toContain("2");
    expect(gammaHeader?.textContent).toContain("1");
  });

  it("preserves incoming sort order within each group", () => {
    render(
      <PrList
        title="All PRs"
        items={items}
        emptyMessage="No PRs."
        renderRow={(item) => <div data-testid="row">{item.name}</div>}
        groupBy={(item) => item.repo}
      />,
    );
    const rows = screen.getAllByTestId("row").map((r) => r.textContent);
    // Within acme/alpha: PR-1 before PR-2
    expect(rows.indexOf("PR-1")).toBeLessThan(rows.indexOf("PR-2"));
    // Within acme/beta: PR-3 before PR-5
    expect(rows.indexOf("PR-3")).toBeLessThan(rows.indexOf("PR-5"));
  });

  it("orders groups by first appearance", () => {
    render(
      <PrList
        title="All PRs"
        items={items}
        emptyMessage="No PRs."
        renderRow={(item) => <div data-testid="row">{item.name}</div>}
        groupBy={(item) => item.repo}
      />,
    );
    const headers = screen.getAllByTestId("group-header");
    const headerTexts = headers.map((h) => h.textContent ?? "");
    const alphaIdx = headerTexts.findIndex((t) => t.includes("acme/alpha"));
    const betaIdx = headerTexts.findIndex((t) => t.includes("acme/beta"));
    const gammaIdx = headerTexts.findIndex((t) => t.includes("acme/gamma"));
    // acme/alpha appears first (index 0), acme/beta second (index 1), acme/gamma third (index 2)
    expect(alphaIdx).toBeLessThan(betaIdx);
    expect(betaIdx).toBeLessThan(gammaIdx);
  });

  it("renders flat list (no subheaders) when groupBy is omitted", () => {
    render(
      <PrList
        title="All PRs"
        items={items}
        emptyMessage="No PRs."
        renderRow={(item) => <div data-testid="row">{item.name}</div>}
      />,
    );
    expect(screen.queryAllByTestId("group-header")).toHaveLength(0);
    expect(screen.getAllByTestId("row")).toHaveLength(5);
  });

  it("shows a single subheader when groupBy is provided and all items share one group", () => {
    const singleGroupItems: Item[] = [
      { repo: "acme/alpha", name: "PR-1" },
      { repo: "acme/alpha", name: "PR-2" },
    ];
    render(
      <PrList
        title="All PRs"
        items={singleGroupItems}
        emptyMessage="No PRs."
        renderRow={(item) => <div data-testid="row">{item.name}</div>}
        groupBy={(item) => item.repo}
      />,
    );
    const headers = screen.getAllByTestId("group-header");
    expect(headers).toHaveLength(1);
    expect(headers[0].textContent).toContain("acme/alpha");
    expect(headers[0].textContent).toContain("2");
  });

  it("renders duplicate primitive items without losing rows when grouped", () => {
    const dupItems = ["a", "a", "b"];
    render(
      <PrList
        title="Letters"
        items={dupItems}
        emptyMessage="No letters."
        renderRow={(item) => <div data-testid="row">{item}</div>}
        groupBy={(item) => item}
      />,
    );
    // Both "a" rows must render even though they are === equal.
    expect(screen.getAllByTestId("row")).toHaveLength(3);
    const aHeader = screen
      .getAllByTestId("group-header")
      .find((h) => h.textContent?.startsWith("a"));
    expect(aHeader?.textContent).toContain("2");
  });

  it("shows emptyMessage when items is empty and groupBy is provided", () => {
    render(
      <PrList
        title="All PRs"
        items={[]}
        emptyMessage="No PRs here."
        renderRow={(item: Item) => <div data-testid="row">{item.name}</div>}
        groupBy={(item) => item.repo}
      />,
    );
    expect(screen.getByText("No PRs here.")).toBeInTheDocument();
    expect(screen.queryAllByTestId("group-header")).toHaveLength(0);
  });

  it("renders subheader as a link to the group url when groupHref is provided", () => {
    render(
      <PrList
        title="All PRs"
        items={items}
        emptyMessage="No PRs."
        renderRow={(item) => <div data-testid="row">{item.name}</div>}
        groupBy={(item) => item.repo}
        groupHref={(key) => `https://github.com/${key}`}
      />,
    );
    const link = screen.getByRole("link", {
      name: /open acme\/alpha on github/i,
    });
    expect(link).toHaveAttribute("href", "https://github.com/acme/alpha");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("renders subheader as plain text (no link) when groupHref is omitted", () => {
    render(
      <PrList
        title="All PRs"
        items={items}
        emptyMessage="No PRs."
        renderRow={(item) => <div data-testid="row">{item.name}</div>}
        groupBy={(item) => item.repo}
      />,
    );
    expect(
      screen.queryByRole("link", { name: /open acme\/alpha on github/i }),
    ).toBeNull();
    const headers = screen.getAllByTestId("group-header");
    expect(headers.some((h) => h.textContent?.includes("acme/alpha"))).toBe(
      true,
    );
  });

  it("renders subheader as plain text when groupHref returns undefined for a key", () => {
    render(
      <PrList
        title="All PRs"
        items={items}
        emptyMessage="No PRs."
        renderRow={(item) => <div data-testid="row">{item.name}</div>}
        groupBy={(item) => item.repo}
        groupHref={() => undefined}
      />,
    );
    expect(screen.queryByRole("link")).toBeNull();
    const headers = screen.getAllByTestId("group-header");
    expect(headers.some((h) => h.textContent?.includes("acme/alpha"))).toBe(
      true,
    );
  });
});

describe("PrList as a tier column", () => {
  it("shows the count as the column's big number, with its caption and description", () => {
    render(
      <PrList
        title="Stuck"
        items={["a", "b"]}
        emptyMessage="None."
        renderRow={(item) => <div>{item}</div>}
        tone="danger"
        caption="PRs · oldest 4d"
        description="Your PRs that CI is holding back."
      />,
    );
    expect(screen.getByTestId("count-badge")).toHaveTextContent("2");
    expect(screen.getByText("PRs · oldest 4d")).toBeInTheDocument();
    expect(screen.getByText("Your PRs that CI is holding back.")).toBeInTheDocument();
  });

  it("tints its border with its tone only when it holds the Next move", () => {
    const { container, rerender } = render(
      <PrList title="Stuck" items={["a"]} emptyMessage="None." renderRow={(i) => <div>{i}</div>} tone="danger" />,
    );
    const section = container.querySelector("section")!;
    expect(section).toHaveClass("border-border");
    rerender(
      <PrList title="Stuck" items={["a"]} emptyMessage="None." renderRow={(i) => <div>{i}</div>} tone="danger" highlighted />,
    );
    expect(section).toHaveClass("border-danger/40");
    expect(section).toHaveAttribute("data-highlighted", "true");
  });

  it("keeps the count visible while the column is folded", () => {
    render(
      <PrList title="Stuck" items={["a", "b", "c"]} emptyMessage="None." renderRow={(i) => <div>{i}</div>} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /stuck/i }));
    expect(screen.queryByText("a")).toBeNull();
    expect(screen.getByTestId("count-badge")).toHaveTextContent("3");
  });
});

describe("PrList groupKeys", () => {
  type CheckItem = { name: string; checks: string[] };

  it("groupKeys — one-to-many: item with two keys appears under both group headers", () => {
    const items: CheckItem[] = [
      { name: "PR-A", checks: ["ci", "lint"] },
      { name: "PR-B", checks: ["ci"] },
    ];
    render(
      <PrList
        title="All PRs"
        items={items}
        emptyMessage="No PRs."
        renderRow={(item) => <div data-testid="row">{item.name}</div>}
        groupKeys={(item) => item.checks}
      />,
    );
    const headers = screen.getAllByTestId("group-header");
    const ciHeader = headers.find((h) => h.textContent?.includes("ci"));
    const lintHeader = headers.find((h) => h.textContent?.includes("lint"));
    expect(ciHeader).toBeDefined();
    expect(lintHeader).toBeDefined();

    // "ci" group should contain both PR-A and PR-B
    const rows = screen.getAllByTestId("row");
    const rowTexts = rows.map((r) => r.textContent);
    // PR-A appears twice (once in ci, once in lint), PR-B once (in ci)
    expect(rowTexts.filter((t) => t === "PR-A")).toHaveLength(2);
    expect(rowTexts.filter((t) => t === "PR-B")).toHaveLength(1);
  });

  it("groupKeys — count-desc then alpha ordering", () => {
    // 3 items with ci, 2 with build, 1 with deploy
    const items: CheckItem[] = [
      { name: "PR-1", checks: ["ci"] },
      { name: "PR-2", checks: ["ci"] },
      { name: "PR-3", checks: ["ci"] },
      { name: "PR-4", checks: ["deploy"] },
      { name: "PR-5", checks: ["build"] },
      { name: "PR-6", checks: ["build"] },
    ];
    render(
      <PrList
        title="All PRs"
        items={items}
        emptyMessage="No PRs."
        renderRow={(item) => <div data-testid="row">{item.name}</div>}
        groupKeys={(item) => item.checks}
      />,
    );
    const headers = screen.getAllByTestId("group-header");
    const headerTexts = headers.map((h) => h.textContent ?? "");
    const ciIdx = headerTexts.findIndex((t) => t.includes("ci"));
    const buildIdx = headerTexts.findIndex((t) => t.includes("build"));
    const deployIdx = headerTexts.findIndex((t) => t.includes("deploy"));
    // Expected order: ci(3) → build(2) → deploy(1)
    expect(ciIdx).toBeLessThan(buildIdx);
    expect(buildIdx).toBeLessThan(deployIdx);
  });

  it("groupKeys — equal-count groups are ordered alphabetically", () => {
    // All groups have count 1, so ordering falls back to alpha (A-Z),
    // regardless of insertion order.
    const items: CheckItem[] = [
      { name: "PR-1", checks: ["gamma"] },
      { name: "PR-2", checks: ["alpha"] },
      { name: "PR-3", checks: ["beta"] },
    ];
    render(
      <PrList
        title="All PRs"
        items={items}
        emptyMessage="No PRs."
        renderRow={(item) => <div data-testid="row">{item.name}</div>}
        groupKeys={(item) => item.checks}
      />,
    );
    const headers = screen.getAllByTestId("group-header");
    const headerTexts = headers.map((h) => h.textContent ?? "");
    const alphaIdx = headerTexts.findIndex((t) => t.includes("alpha"));
    const betaIdx = headerTexts.findIndex((t) => t.includes("beta"));
    const gammaIdx = headerTexts.findIndex((t) => t.includes("gamma"));
    expect(alphaIdx).toBeLessThan(betaIdx);
    expect(betaIdx).toBeLessThan(gammaIdx);
  });

  it("groupKeys — empty array items are skipped", () => {
    const items: CheckItem[] = [
      { name: "PR-A", checks: ["ci"] },
      { name: "PR-B", checks: [] },
    ];
    render(
      <PrList
        title="All PRs"
        items={items}
        emptyMessage="No PRs."
        renderRow={(item) => <div data-testid="row">{item.name}</div>}
        groupKeys={(item) => item.checks}
      />,
    );
    const rows = screen.getAllByTestId("row");
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toBe("PR-A");
  });

  it("groupKeys — deduped keys per item: duplicate keys render item once per group", () => {
    const items: CheckItem[] = [
      { name: "PR-A", checks: ["ci", "ci"] },
      { name: "PR-B", checks: ["ci"] },
    ];
    render(
      <PrList
        title="All PRs"
        items={items}
        emptyMessage="No PRs."
        renderRow={(item) => <div data-testid="row">{item.name}</div>}
        groupKeys={(item) => item.checks}
      />,
    );
    const rows = screen.getAllByTestId("row");
    const rowTexts = rows.map((r) => r.textContent);
    // PR-A has ["ci","ci"] deduped to ["ci"], so it appears once in "ci" group
    expect(rowTexts.filter((t) => t === "PR-A")).toHaveLength(1);
    expect(rowTexts.filter((t) => t === "PR-B")).toHaveLength(1);
  });
});

describe("PrList group subheader count badge", () => {
  it("group subheader count badge is a solid pill (bg-foreground text-background), the repo name in its own case", () => {
    type Item = { repo: string; name: string };
    const items: Item[] = [
      { repo: "acme/alpha", name: "PR-1" },
      { repo: "acme/alpha", name: "PR-2" },
    ];
    render(
      <PrList
        title="All PRs"
        items={items}
        emptyMessage="No PRs."
        renderRow={(item) => <div data-testid="row">{item.name}</div>}
        groupBy={(item) => item.repo}
        groupHref={(repo) => `https://github.com/${repo}`}
      />,
    );
    // The group subheader contains the group name AND the count badge.
    // Find the badge span inside the group header.
    const headers = screen.getAllByTestId("group-header");
    expect(headers).toHaveLength(1);
    // The count badge is the last span child of the group header div.
    // It should have bg-border and text-foreground, not bg-surface or text-muted.
    const header = headers[0];
    // Find the span that contains the count number ("2")
    const countSpan = Array.from(header.querySelectorAll("span")).find(
      (s) => s.textContent?.trim() === "2",
    );
    expect(countSpan).toBeDefined();
    expect(countSpan).toHaveClass("bg-foreground");
    expect(countSpan).toHaveClass("text-background");
    // Owner and name split, and no uppercase: a repo must not read as a section label.
    expect(header.textContent).toContain("acme/alpha");
    expect(header.querySelector(".uppercase")).toBeNull();
    expect(Array.from(header.querySelectorAll("span")).find((s) => s.textContent === "acme/")).toHaveClass("text-muted");
  });
});

describe("PrList group name", () => {
  const groupName = (key: string, href?: string) => {
    render(
      <PrList title="All PRs" items={[{ key }]} emptyMessage="No PRs." renderRow={() => <div />}
        groupBy={(i) => i.key} groupHref={href ? () => href : undefined} />,
    );
    return screen.getByTestId("group-header");
  };

  it("keeps a check name with a slash whole", () => {
    const header = groupName("ci/lint");
    expect(header.textContent).toContain("ci/lint");
    expect(Array.from(header.querySelectorAll("span")).some((s) => s.textContent === "ci/")).toBe(false);
  });

  it("keeps a check name without a slash whole", () => {
    expect(groupName("e2e").textContent).toContain("e2e");
  });

  it("splits a repo into a muted owner and its name", () => {
    const header = groupName("acme/api", "https://github.com/acme/api");
    expect(Array.from(header.querySelectorAll("span")).find((s) => s.textContent === "acme/")).toHaveClass("text-muted");
  });
});

describe("PrList — collapsing a group", () => {
  const items = [
    { name: "one", repo: "acme/alpha" },
    { name: "two", repo: "acme/alpha" },
    { name: "three", repo: "acme/beta" },
  ];

  const renderGrouped = (extra: Record<string, unknown> = {}) =>
    render(
      <PrList
        title="All PRs"
        items={items}
        emptyMessage="No PRs."
        renderRow={(item) => <div data-testid="row">{item.name}</div>}
        groupBy={(item) => item.repo}
        {...extra}
      />,
    );

  const toggle = (key: string) =>
    screen.getAllByRole("button").find((b) => b.textContent?.includes(key))!;

  it("opens every group by default, so grouping alone hides nothing", () => {
    renderGrouped();
    expect(screen.getAllByTestId("row")).toHaveLength(3);
    expect(toggle("acme/alpha")).toHaveAttribute("aria-expanded", "true");
  });

  it("hides a group's rows when its header is clicked, and brings them back", () => {
    renderGrouped();
    fireEvent.click(toggle("acme/alpha"));
    expect(screen.getAllByTestId("row")).toHaveLength(1);
    expect(screen.getByTestId("row")).toHaveTextContent("three");
    expect(toggle("acme/alpha")).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toggle("acme/alpha"));
    expect(screen.getAllByTestId("row")).toHaveLength(3);
  });

  it("collapses only the group that was clicked", () => {
    renderGrouped();
    fireEvent.click(toggle("acme/alpha"));
    expect(toggle("acme/beta")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("three")).toBeInTheDocument();
  });

  it("keeps the name and the count visible while collapsed — that is the point", () => {
    renderGrouped();
    fireEvent.click(toggle("acme/alpha"));
    const button = toggle("acme/alpha");
    expect(button).toHaveTextContent("acme/alpha");
    expect(within(button).getByText("2")).toBeInTheDocument();
  });

  it("points the toggle at the list it controls", () => {
    renderGrouped();
    const panelId = toggle("acme/alpha").getAttribute("aria-controls");
    expect(panelId).toBeTruthy();
    expect(document.getElementById(panelId!)?.tagName).toBe("UL");
  });

  it("leaves the GitHub link outside the toggle, so collapsing is not a click away from a new tab", () => {
    renderGrouped({ groupHref: (key: string) => `https://github.com/${key}` });
    const link = screen.getByRole("link", { name: /open acme\/alpha on github/i });
    expect(link).toHaveAttribute("href", "https://github.com/acme/alpha");
    // An anchor inside a button is invalid HTML and would swallow the toggle.
    expect(toggle("acme/alpha").contains(link)).toBe(false);
  });

  it("still collapses when there is no link to sit beside", () => {
    renderGrouped();
    expect(screen.queryByRole("link")).toBeNull();
    fireEvent.click(toggle("acme/alpha"));
    expect(screen.getAllByTestId("row")).toHaveLength(1);
  });

  const listOf = (data: { name: string; repo: string }[]) => (
    <PrList
      title="All PRs"
      items={data}
      emptyMessage="No PRs."
      renderRow={(item) => <div data-testid="row">{item.name}</div>}
      groupBy={(item) => item.repo}
    />
  );

  it("forgets a fold once its group stops existing, so the group does not come back folded", () => {
    // The trap: fold acme/alpha away, its last PR clears, a new one lands
    // tomorrow — and the group returns already folded, hiding work nobody
    // chose to hide.
    const { rerender } = render(listOf(items));
    fireEvent.click(toggle("acme/alpha"));
    expect(screen.getAllByTestId("row")).toHaveLength(1);

    // Group headers specifically — the section's own fold toggle is a button
    // too, and counting every button would make this assertion about the
    // wrong thing.
    rerender(listOf([{ name: "three", repo: "acme/beta" }]));
    expect(screen.queryAllByTestId("group-header")).toHaveLength(1);

    rerender(listOf(items));
    expect(screen.getAllByTestId("row")).toHaveLength(3);
    expect(toggle("acme/alpha")).toHaveAttribute("aria-expanded", "true");
  });

  it("keeps a fold while its group is still there, across a re-render", () => {
    const { rerender } = render(listOf(items));
    fireEvent.click(toggle("acme/alpha"));
    rerender(listOf([...items, { name: "four", repo: "acme/beta" }]));
    expect(toggle("acme/alpha")).toHaveAttribute("aria-expanded", "false");
  });

  it("drops the other mode's folds when the grouping changes under it", () => {
    // Repo keys and check keys share one Set. They cannot collide today, but
    // the pruning is what makes that true rather than a coincidence.
    const { rerender } = render(listOf(items));
    fireEvent.click(toggle("acme/alpha"));
    rerender(
      <PrList
        title="All PRs"
        items={items}
        emptyMessage="No PRs."
        renderRow={(item) => <div data-testid="row">{item.name}</div>}
        groupBy={() => "build"}
      />,
    );
    expect(toggle("build")).toHaveAttribute("aria-expanded", "true");

    rerender(listOf(items));
    expect(toggle("acme/alpha")).toHaveAttribute("aria-expanded", "true");
  });
});

describe("PrList — collapsing the section", () => {
  const items = ["alpha", "beta", "gamma"];
  const renderList = (props: Record<string, unknown> = {}) =>
    render(
      <PrList
        title="Ready to merge"
        items={items}
        emptyMessage="Nothing here."
        renderRow={(item) => <div data-testid="row">{item}</div>}
        {...props}
      />,
    );
  const header = () => screen.getByRole("button", { name: /ready to merge/i });

  it("starts open, so a section never hides work by default", () => {
    renderList();
    expect(header()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByTestId("row")).toHaveLength(3);
  });

  it("folds the rows away and brings them back", () => {
    renderList();
    fireEvent.click(header());
    expect(header()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryAllByTestId("row")).toHaveLength(0);

    fireEvent.click(header());
    expect(screen.getAllByTestId("row")).toHaveLength(3);
  });

  // The whole reason folding a work queue is safe: what you folded still says
  // how much is in it.
  it("keeps the title and the count on screen while folded", () => {
    renderList();
    fireEvent.click(header());
    expect(screen.getByText("Ready to merge")).toBeInTheDocument();
    expect(screen.getByTestId("count-badge")).toHaveTextContent("3");
  });

  it("folds the empty message away too, so an empty section costs one line", () => {
    renderList({ items: [] });
    expect(screen.getByText("Nothing here.")).toBeInTheDocument();
    fireEvent.click(header());
    expect(screen.queryByText("Nothing here.")).not.toBeInTheDocument();
  });

  it("folds a grouped section whole, groups and all", () => {
    renderList({
      items: [
        { name: "one", repo: "acme/alpha" },
        { name: "two", repo: "acme/beta" },
      ],
      renderRow: (item: { name: string }) => (
        <div data-testid="row">{item.name}</div>
      ),
      groupBy: (item: { repo: string }) => item.repo,
    });
    expect(screen.getAllByTestId("group-header")).toHaveLength(2);
    fireEvent.click(header());
    expect(screen.queryAllByTestId("group-header")).toHaveLength(0);
    expect(screen.queryAllByTestId("row")).toHaveLength(0);
  });

  it("points aria-controls at the body it actually governs", () => {
    renderList();
    const id = header().getAttribute("aria-controls");
    expect(id).toBeTruthy();
    expect(document.getElementById(id!)).toContainElement(
      screen.getAllByTestId("row")[0],
    );
  });

  // Two sections on one page must not share a fold.
  it("gives each section its own fold", () => {
    render(
      <>
        <PrList
          title="Ready to merge"
          items={items}
          emptyMessage="Nothing here."
          renderRow={(item) => <div data-testid="ready-row">{item}</div>}
        />
        <PrList
          title="Stuck on checks"
          items={items}
          emptyMessage="Nothing here."
          renderRow={(item) => <div data-testid="stuck-row">{item}</div>}
        />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: /ready to merge/i }));
    expect(screen.queryAllByTestId("ready-row")).toHaveLength(0);
    expect(screen.getAllByTestId("stuck-row")).toHaveLength(3);
  });
});

// The section is the landing site for the summary tiles. tabIndex is what makes
// it one: without it the viewport moves and the caret does not.
describe("PrList — as a jump target", () => {
  it("gives the section the id it was handed, and focus with it", () => {
    const { container } = render(
      <PrList
        title="Ready to merge"
        items={[]}
        emptyMessage="none"
        renderRow={() => null}
        id="ready"
      />,
    );
    const section = container.querySelector("section")!;
    expect(section).toHaveAttribute("id", "ready");
    expect(section).toHaveAttribute("tabindex", "-1");
  });
});

describe("PrList people chips", () => {
  type Item = { name: string; who: string[] };
  const items: Item[] = [
    { name: "PR-1", who: ["dave"] },
    { name: "PR-2", who: ["dave", "alice"] },
    { name: "PR-3", who: ["alice"] },
    { name: "PR-4", who: ["dave"] },
    { name: "PR-5", who: ["carol"] },
    { name: "PR-6", who: ["erin"] },
    { name: "PR-7", who: ["frank"] },
  ];
  const renderList = (list = items) =>
    render(
      <PrList
        title="Waiting on others"
        items={list}
        emptyMessage="none"
        people={(i) => i.who}
        renderRow={(i) => <div data-testid="row">{i.name}</div>}
      />,
    );
  const chips = () => within(screen.getByRole("group", { name: /by person/i })).getAllByRole("button");

  it("counts each person once per PR, most first, the rest behind +N", () => {
    renderList();
    expect(chips().map((b) => b.textContent)).toEqual(["@dave 3", "@alice 2", "@carol 1", "@erin 1", "+1"]);
  });

  it("filters the rows to the picked person and back", () => {
    renderList();
    fireEvent.click(screen.getByRole("button", { name: "@alice 2" }));
    expect(screen.getAllByTestId("row").map((r) => r.textContent)).toEqual(["PR-2", "PR-3"]);
    expect(screen.getByRole("button", { name: "@alice 2" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "@alice 2" }));
    expect(screen.getAllByTestId("row")).toHaveLength(7);
  });

  it("opens the hidden people with +N", () => {
    renderList();
    fireEvent.click(screen.getByRole("button", { name: "Show 1 more" }));
    expect(screen.getByRole("button", { name: "@frank 1" })).toBeInTheDocument();
  });

  it("drops the filter when the picked person leaves the list", () => {
    const { rerender } = renderList();
    fireEvent.click(screen.getByRole("button", { name: "@carol 1" }));
    const left = items.filter((i) => i.name !== "PR-5");
    rerender(
      <PrList title="Waiting on others" items={left} emptyMessage="none" people={(i) => i.who}
        renderRow={(i) => <div data-testid="row">{i.name}</div>} />,
    );
    expect(screen.getAllByTestId("row")).toHaveLength(6);
  });

  it("outlines a clear leader, and nobody on a tie", () => {
    const { unmount } = renderList();
    expect(screen.getByRole("button", { name: "@dave 3" }).className).toContain("border-warning");
    expect(screen.getByRole("button", { name: "@alice 2" }).className).not.toContain("border-warning");
    unmount();
    renderList([{ name: "PR-1", who: ["dave"] }, { name: "PR-2", who: ["alice"] }]);
    expect(screen.getByRole("button", { name: "@dave 1" }).className).not.toContain("border-warning");
  });

  it("filters inside groups too", () => {
    render(
      <PrList title="Waiting on others" items={items} emptyMessage="none" people={(i) => i.who}
        groupBy={(i) => (i.name < "PR-4" ? "acme/api" : "acme/web")}
        renderRow={(i) => <div data-testid="row">{i.name}</div>} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "@dave 3" }));
    expect(screen.getAllByTestId("row").map((r) => r.textContent)).toEqual(["PR-1", "PR-2", "PR-4"]);
    expect(screen.getAllByTestId("group-header")).toHaveLength(2);
  });

  it("shows no chips when one person covers it all", () => {
    renderList([{ name: "PR-1", who: ["dave"] }, { name: "PR-2", who: ["dave"] }]);
    expect(screen.queryByRole("group", { name: /by person/i })).toBeNull();
  });
});
