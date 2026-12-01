import { describe, expect, it } from "vitest";
import { screenOf, screenUrl, startScreen } from "@/app/_components/screens";

// Each checker screen's address, so a refresh stays on the same screen.
describe("screen addresses", () => {
  it("gives each screen its own address", () => {
    expect(screenUrl("welcome")).toBe("/");
    expect(screenUrl("form")).toBe("/?skrin=semak");
    expect(screenUrl("number")).toBe("/?skrin=nombor");
    expect(screenUrl("result")).toBe("/?skrin=keputusan");
  });

  it("reads the screen back from ?skrin=, defaulting to the welcome screen", () => {
    expect(screenOf("semak")).toBe("form");
    expect(screenOf("nombor")).toBe("number");
    expect(screenOf("keputusan")).toBe("result");
    expect(screenOf(undefined)).toBe("welcome");
    expect(screenOf("lain")).toBe("welcome");
    expect(screenOf(["semak", "nombor"])).toBe("welcome"); // a repeated ?skrin= is ignored
  });

  it("opens the form when a result page is refreshed (the message is never kept)", () => {
    expect(startScreen("keputusan")).toBe("form");
    expect(startScreen("semak")).toBe("form");
    expect(startScreen("nombor")).toBe("number");
    expect(startScreen(undefined)).toBe("welcome");
  });
});
