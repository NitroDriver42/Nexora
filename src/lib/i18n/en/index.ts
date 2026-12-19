/**
 * Engels woordenboek (ADR 0021). Sleutel = de Nederlandse tekst, waarde = de Engelse.
 * Per gebied een bestand; tests/i18n.test.ts controleert dat een sleutel overal dezelfde vertaling heeft.
 */
import alerts from "./alerts";
import auth from "./auth";
import common from "./common";
import demo from "./demo";
import device from "./device";
import exchange from "./exchange";
import infra from "./infra";
import lib from "./lib";
import pages from "./pages";
import settings from "./settings";
import shell from "./shell";
import topology from "./topology";
import workspaces from "./workspaces";

export const AREAS = { alerts, auth, common, demo, device, exchange, infra, lib, pages, settings, shell, topology, workspaces } as const;

export const en = { ...alerts, ...auth, ...common, ...demo, ...device, ...exchange, ...infra, ...lib, ...pages, ...settings, ...shell, ...topology, ...workspaces } as const;
