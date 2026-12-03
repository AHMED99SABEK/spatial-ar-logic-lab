import type { HTMLAttributes, ReactNode } from "react";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Raised surface (subtle shadow) for cards floating over plain background */
  raised?: boolean;
  children: ReactNode;
}

/**
 * Content container. Over the AR camera feed, prefer translucent usage via
 * the `overlay` prop so the camera remains visible — the default is opaque.
 */
export function Card({ raised, className = "", children, ...rest }: CardProps) {
  return (
    <div
      className={`rounded-lg border border-border bg-surface ${
        raised ? "shadow-elevation-2" : "shadow-elevation-1"
      } ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardHeader({ className = "", children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`px-4 pt-4 pb-2 ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function CardTitle({ className = "", children, ...rest }: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2 className={`text-subtitle font-semibold text-text-primary ${className}`} {...rest}>
      {children}
    </h2>
  );
}

export function CardContent({ className = "", children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`px-4 pb-4 text-body text-text-secondary ${className}`} {...rest}>
      {children}
    </div>
  );
}
