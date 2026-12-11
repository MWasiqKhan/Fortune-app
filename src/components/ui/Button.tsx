import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Spinner } from "./Spinner";

export type ButtonVariant = "primary" | "accent" | "secondary" | "ghost" | "danger";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "btn-primary",
  accent: "btn-accent",
  secondary: "btn-secondary",
  ghost: "btn-ghost",
  danger: "btn-danger",
};

/**
 * The one button. primary = ink (one per section), accent = gold (only the key action on dark panels),
 * secondary = white with border, ghost = no border, danger = destructive. `loading` shows a spinner + text.
 */
export function Button({
  variant = "primary",
  size,
  loading,
  loadingText,
  icon,
  className = "",
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: "sm";
  loading?: boolean;
  loadingText?: string;
  icon?: ReactNode;
}) {
  return (
    <button className={`${VARIANT[variant]} ${size === "sm" ? "btn-sm" : ""} ${className}`} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <Spinner /> : icon}
      {loading && loadingText ? loadingText : children}
    </button>
  );
}

/** Class names for a Link styled as a button. */
export const buttonClass = (variant: ButtonVariant = "primary", size?: "sm") => `${VARIANT[variant]}${size === "sm" ? " btn-sm" : ""}`;
