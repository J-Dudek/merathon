import { describe, expect, it } from "vitest";
import { resolveLanguage, translate, translatePlural } from "./index";

describe("resolveLanguage", () => {
  it("uses the chosen language, whatever the browser's", () => {
    expect(resolveLanguage("en", ["fr-FR"])).toBe("en");
    expect(resolveLanguage("fr", ["en-US"])).toBe("fr");
  });

  it("without a choice, uses the first browser language Merathon speaks", () => {
    expect(resolveLanguage(undefined, ["en-US", "en"])).toBe("en");
    expect(resolveLanguage(undefined, ["fr-BE"])).toBe("fr");
    expect(resolveLanguage(undefined, ["de-DE", "FR"])).toBe("fr");
    expect(resolveLanguage("de", ["en-GB", "fr"])).toBe("en");
  });

  it("falls back to English when the browser speaks none of them", () => {
    expect(resolveLanguage(undefined, ["de-DE", "es"])).toBe("en");
    expect(resolveLanguage(undefined)).toBe("en");
  });
});

describe("translate", () => {
  it("returns the French source, and its English translation", () => {
    expect(translate("fr", "Fermer")).toBe("Fermer");
    expect(translate("en", "Fermer")).toBe("Close");
  });

  it("fills in the parameters", () => {
    expect(translate("en", "Branche {name} créée", { name: "main" })).toBe("Branch main created");
  });
});

describe("translatePlural", () => {
  it("applies the plural rule of each language to zero", () => {
    expect(translatePlural("fr", 0, "{n} fichier", "{n} fichiers")).toBe("0 fichier");
    expect(translatePlural("en", 0, "{n} fichier", "{n} fichiers")).toBe("0 files");
    expect(translatePlural("en", 1, "{n} fichier", "{n} fichiers")).toBe("1 file");
  });
});
