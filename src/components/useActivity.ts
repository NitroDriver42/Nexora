"use client";

import { useEffect } from "react";
import { activity } from "@/lib/activity";

/** Meldt werk aan zolang `active` waar is (een formulier, overgang of verzoek dat bezig is); het logo pulseert dan. */
export function useActivity(active: boolean) {
  useEffect(() => (active ? activity.begin() : undefined), [active]);
}
