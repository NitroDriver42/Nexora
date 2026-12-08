import { describe, expect, it } from "vitest";
import { pickActiveOrg } from "@/lib/environment";

const PROD_A = "aaaaaaaa-0000-4000-8000-000000000001";
const PROD_B = "bbbbbbbb-0000-4000-8000-000000000002";
const DEMO_A = "aaaaaaaa-0000-4000-8000-0000000000d1";
const FOREIGN = "ffffffff-0000-4000-8000-000000000009";

describe("pickActiveOrg", () => {
  it("zonder lidmaatschap is er geen organisatie", () => {
    expect(pickActiveOrg([], PROD_A, null)).toBeNull();
  });
  it("zonder keuze is het de eerste (productie)organisatie", () => {
    expect(pickActiveOrg([PROD_A, PROD_B], undefined, null)).toEqual({ baseId: PROD_A, activeId: PROD_A });
  });
  it("kiest een andere eigen organisatie", () => {
    expect(pickActiveOrg([PROD_A, PROD_B], PROD_B, null)).toEqual({ baseId: PROD_B, activeId: PROD_B });
  });
  it("kiest de demo-omgeving van een eigen organisatie, met de rol van die organisatie", () => {
    expect(pickActiveOrg([PROD_A, PROD_B], DEMO_A, { id: DEMO_A, parent_id: PROD_A })).toEqual({ baseId: PROD_A, activeId: DEMO_A });
  });
  it("valt terug op productie bij een onbekende of vreemde organisatie", () => {
    expect(pickActiveOrg([PROD_A], FOREIGN, null)).toEqual({ baseId: PROD_A, activeId: PROD_A });
    expect(pickActiveOrg([PROD_A], FOREIGN, { id: FOREIGN, parent_id: PROD_B })).toEqual({ baseId: PROD_A, activeId: PROD_A });
  });
  it("vertrouwt een sandbox niet die niet bij de gevraagde id hoort", () => {
    expect(pickActiveOrg([PROD_A], FOREIGN, { id: DEMO_A, parent_id: PROD_A })).toEqual({ baseId: PROD_A, activeId: PROD_A });
  });
});
