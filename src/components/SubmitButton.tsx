"use client";

import { useFormStatus } from "react-dom";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useActivity } from "./useActivity";

export default function SubmitButton({ children, className = "btn", disabled, formAction, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { children?: ReactNode }) {
  const { pending } = useFormStatus();
  useActivity(pending);
  return <button {...rest} formAction={formAction} disabled={pending || disabled} aria-busy={pending} className={`${className}${pending ? " is-pending" : ""}`}>{children}</button>;
}
