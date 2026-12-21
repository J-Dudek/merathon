import "@testing-library/jest-dom";
import { configure } from "@testing-library/react";

// findBy… et waitFor attendent 1 s par défaut. Sous charge (seize workers, une CI lente, un navigateur qui se ferme à
// côté), un rendu asynchrone peut dépasser ce délai : vu sur FileEditorDialog (Échap d'Android), une fois en CI et une
// fois en local. Un test qui réussit n'attend pas plus longtemps ; seul un échec met 5 s à être signalé.
configure({ asyncUtilTimeout: 5000 });

// Sans langue choisie, l'interface prend celle du navigateur (voir i18n) : jsdom se dit en-US. Les tests vérifient les
// textes français du code source : ils simulent donc un navigateur en français, avant le chargement de i18n. Les tests
// sous Node (sans DOM) n'affichent pas l'interface.
if (typeof window !== "undefined") {
  Object.defineProperty(window.navigator, "language", { value: "fr-FR", configurable: true });
  Object.defineProperty(window.navigator, "languages", { value: ["fr-FR", "fr"], configurable: true });
}
