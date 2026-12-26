import { expect, it } from "vitest";
import { understand } from "@/agent/understand";
import type { Preview } from "@/commerce/orders";
import { asStars, pickVoice, readCommand, sentences, spoken } from "@/ui/voice";

const preview = {
  items: [{ quantity: 2, name: "Masala Dosa" }], restaurant: { name: "Dosa Corner 3" }, total: 1240, eta_minutes: 31, warnings: [],
} as unknown as Preview;

it("ends, repeats and switches the screen by voice", () => {
  for (const said of ["bye", "Bye bye.", "stop listening", "Okay, stop listening please", "band karo", "end voice chat"]) expect(readCommand(said, false), said).toBe("end");
  expect(readCommand("Say that again", false)).toBe("repeat");
  expect(readCommand("show me the map", false)).toBe(readCommand("show map", false));
  expect(readCommand("show my food", false)).toBe("scene");
  expect(readCommand("order the same again", false)).toBe("again");
  for (const said of ["order biryani", "yes", "cancel my order", "same as last time", "something without peanuts"]) expect(readCommand(said, false), said).toBeNull();
});

it("leaves a plain 'stop' to Genie while an order waits for a yes", () => {
  expect(readCommand("stop", true)).toBeNull();
  expect(understand("stop").no).toBe(true);
  expect(readCommand("stop", false)).toBe("end");
});

it("says the dish, the kitchen, the total and the time before it asks for a yes", () => {
  const text = spoken("Here is your preview. Shall I place it?", preview);
  for (const part of ["2 Masala Dosa", "Dosa Corner 3", "1,240", "31 minutes", "Say yes"]) expect(text).toContain(part);
  expect(text).not.toContain("Shall I place it");
  const over = "₹1240 is over your usual budget of ₹800.";
  expect(spoken(`Two dosas. ${over} Shall I place it?`, { ...preview, warnings: [over] }).split(over)).toHaveLength(2); // said once
  expect(spoken("I have added it. Please say yes to preview the order.", preview).match(/say yes/gi)).toHaveLength(1);
  expect(spoken("Yeh raha aapka preview. Order kar doon?", preview)).toContain("haan boliye");
});

it("does not repeat a bill that Genie just read out", () => {
  const text = spoken("2 × Masala Dosa from Dosa Corner 3, ₹1,240, about 31 minutes. Shall I place it?", preview);
  expect(text.match(/Dosa Corner 3/g)).toHaveLength(1);
});

it("speaks one sentence at a time, with prices as words", () => {
  expect(sentences("It costs ₹1,240, about 31 minutes. Shall I place it?")).toEqual(["It costs 1,240 rupees, about 31 minutes.", "Shall I place it?"]);
  expect(sentences("Rated 4.5 stars. 2 × Idli")).toEqual(["Rated 4.5 stars.", "2 Idli"]);
  expect(sentences("")).toEqual([]);
});

it("takes a bare number as stars, and stars as a rating", () => {
  expect(asStars("Five.")).toBe("Five stars");
  expect(asStars("make it two")).toBe("make it two");
  expect(understand("Five stars")).toMatchObject({ action: "rate", quantity: 5 });
  expect(understand("4 out of 5")).toMatchObject({ action: "rate", quantity: 4 });
  expect(understand("dosa from a five star place").action).not.toBe("rate");
});

it("prefers a natural Indian voice", () => {
  const voices = [{ name: "Alex", lang: "en-US" }, { name: "Heera", lang: "en-IN" }, { name: "Neerja Online (Natural)", lang: "en-IN" }, { name: "Google हिन्दी", lang: "hi-IN" }];
  expect(pickVoice(voices, "Your food is here.")?.name).toBe("Neerja Online (Natural)");
  expect(pickVoice(voices, "Lagbhag 30 minute mein aayega.")?.lang).toBe("hi-IN");
  expect(pickVoice([{ name: "Anna", lang: "de-DE" }], "Hello")).toBeNull();
});
