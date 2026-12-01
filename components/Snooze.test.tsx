import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SnoozeMenu, SnoozedFold } from "./Snooze";

const openMenu = (onSnooze = vi.fn()) => {
  render(<SnoozeMenu title="Fix the thing" onSnooze={onSnooze} />);
  const moon = screen.getByRole("button", { name: "Snooze Fix the thing" });
  fireEvent.click(moon);
  return { moon, onSnooze };
};

describe("SnoozeMenu", () => {
  it("opens the menu of wake times from the moon", () => {
    const { moon } = openMenu();
    expect(moon).toHaveAttribute("aria-expanded", "true");
    expect(moon).toHaveAttribute("aria-controls", screen.getByRole("menu", { name: "Snooze until" }).id);
    expect(screen.getAllByRole("menuitem").map((b) => b.textContent)).toEqual([
      "Tomorrow, 9:00",
      "Monday, 9:00",
      "Until it changes",
    ]);
  });

  it("reports the choice and closes", () => {
    const { onSnooze } = openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Until it changes" }));
    expect(onSnooze).toHaveBeenCalledWith("change");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("closes on a click elsewhere, but not on a click inside", () => {
    openMenu();
    fireEvent.mouseDown(screen.getByRole("menuitem", { name: "Monday, 9:00" }));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("closes on Escape and gives focus back to the moon", () => {
    const { moon } = openMenu();
    fireEvent.keyDown(document, { key: "ArrowDown" });
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(moon).toHaveFocus();
    expect(moon).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps Escape from also closing what the menu sits in", () => {
    const outer = vi.fn();
    document.addEventListener("keydown", outer);
    openMenu();
    fireEvent.keyDown(document, { key: "Escape" });
    document.removeEventListener("keydown", outer);
    expect(outer).not.toHaveBeenCalled();
  });

  it("closes again when the moon is clicked a second time", () => {
    const { moon } = openMenu();
    fireEvent.click(moon);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("SnoozedFold", () => {
  it("renders nothing when nothing is asleep", () => {
    const { container } = render(<SnoozedFold items={[]} onWake={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists what is asleep, when it wakes, and wakes one on request", () => {
    const onWake = vi.fn();
    render(
      <SnoozedFold
        items={[
          { id: "a", title: "Fix the thing", repo: "acme/web", number: 42, snooze: { kind: "change", mark: "m" } },
          { id: "b", title: "Bump deps", repo: "acme/api", number: 7, snooze: { kind: "change", mark: "n" } },
        ]}
        onWake={onWake}
      />,
    );
    expect(screen.getByText("Snoozed").nextSibling).toHaveTextContent("2");
    expect(screen.getByText(/acme\/web #42 · wakes when it changes/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Wake Bump deps" }));
    expect(onWake).toHaveBeenCalledWith("b");
  });
});
