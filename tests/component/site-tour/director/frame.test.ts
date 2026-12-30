import { expect, test, vi } from "vitest";

import { guardFrame } from "@site-tour/director/frame";

test("replaces hash links, opens GitHub repo links in a new tab, blocks PR and other external links, and gates focus", () => {
  const origFocus = HTMLElement.prototype.focus;
  const origSvgFocus = SVGElement.prototype.focus;
  const origScroll = Element.prototype.scrollIntoView;
  const origHash = window.location.hash;

  const added: {
    type: string;
    listener: EventListenerOrEventListenerObject;
    options?: boolean | AddEventListenerOptions;
  }[] = [];
  const origAdd = document.addEventListener.bind(document);
  const addSpy = vi
    .spyOn(document, "addEventListener")
    .mockImplementation((type, listener, options) => {
      added.push({ type, listener, options });
      origAdd(type, listener, options);
    });
  const open = vi.spyOn(window, "open").mockImplementation(() => null);
  const hasFocus = vi.spyOn(document, "hasFocus").mockReturnValue(false);
  const box = document.createElement("div");
  document.body.append(box);

  try {
    const guards = guardFrame(window);

    // Hash link replaces location without leaving the frame.
    const hashLink = document.createElement("a");
    hashLink.setAttribute("href", "#sources");
    box.append(hashLink);
    hashLink.click();
    expect(window.location.hash).toBe("#sources");

    // Non-PR GitHub repo link opens in a new tab.
    const repoLink = document.createElement("a");
    repoLink.setAttribute("href", "https://github.com/Olanetsoft/agent-lookout");
    box.append(repoLink);
    repoLink.click();
    expect(open).toHaveBeenCalledWith(
      "https://github.com/Olanetsoft/agent-lookout",
      "_blank",
      "noopener,noreferrer",
    );

    // Pull request link and non-GitHub link are blocked.
    open.mockClear();
    const prLink = document.createElement("a");
    prLink.setAttribute("href", "https://github.com/Olanetsoft/agent-lookout/pull/42");
    const otherLink = document.createElement("a");
    otherLink.setAttribute("href", "https://example.com");
    box.append(prLink, otherLink);
    prLink.click();
    otherLink.click();
    expect(open).not.toHaveBeenCalled();

    // While not yours and unfocused, focus() is suppressed; once setYours(true), focus works.
    const btn = document.createElement("button");
    btn.textContent = "Action";
    box.append(btn);
    btn.focus();
    expect(document.activeElement).not.toBe(btn);

    guards.setYours(true);
    btn.focus();
    expect(document.activeElement).toBe(btn);

    // scrollIntoView scrolls an inner overflow container.
    const scroller = document.createElement("div");
    scroller.style.overflowY = "auto";
    scroller.style.height = "100px";
    const spacer = document.createElement("div");
    spacer.style.height = "400px";
    const target = document.createElement("div");
    target.style.height = "40px";
    scroller.append(spacer, target);
    box.append(scroller);
    target.scrollIntoView({ block: "end" });
    expect(scroller.scrollTop).toBeGreaterThan(0);
  } finally {
    box.remove();
    for (const { type, listener, options } of added) {
      document.removeEventListener(type, listener, options);
    }
    addSpy.mockRestore();
    open.mockRestore();
    hasFocus.mockRestore();
    HTMLElement.prototype.focus = origFocus;
    SVGElement.prototype.focus = origSvgFocus;
    Element.prototype.scrollIntoView = origScroll;
    window.location.replace(origHash || "#");
  }
});
