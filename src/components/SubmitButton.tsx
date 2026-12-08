"use client";

import { useFormStatus } from "react-dom";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export default function SubmitButton({ children, className = "btn", disabled, formAction, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { children?: ReactNode }) {
  const { pending } = useFormStatus();
  return <button {...rest} formAction={formAction} disabled={pending || disabled} aria-busy={pending} className={`${className}${pending ? " is-pending" : ""}`}>{children}</button>;
}
