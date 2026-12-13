/**
 * Engels woordenboek (ADR 0021). Sleutel = de Nederlandse tekst, waarde = de Engelse.
 * Per gebied een bestand; tests/i18n.test.ts controleert dat een sleutel overal dezelfde vertaling heeft.
 */
import alerts from "./alerts";
import auth from "./auth";
import common from "./common";
import device from "./device";
import infra from "./infra";
import lib from "./lib";
import pages from "./pages";
import settings from "./settings";
import shell from "./shell";
import topology from "./topology";

export const AREAS = { alerts, auth, common, device, infra, lib, pages, settings, shell, topology } as const;

export const en = { ...alerts, ...auth, ...common, ...device, ...infra, ...lib, ...pages, ...settings, ...shell, ...topology } as const;
