import * as React from "react";

import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, inputMode, onFocus, ...props }, ref) => {
    const isNumber = type === "number";

    // Mobile-first numeric UX: when the field gets focus, select the whole
    // value so the user's first keystroke overwrites the existing number
    // (typically a placeholder "0") instead of being appended after it.
    const handleFocus = React.useCallback(
      (e: React.FocusEvent<HTMLInputElement>) => {
        if (isNumber) {
          // requestAnimationFrame avoids iOS Safari losing the selection
          // when the virtual keyboard opens on focus.
          requestAnimationFrame(() => {
            try {
              e.target.select();
            } catch {
              /* noop */
            }
          });
        }
        onFocus?.(e);
      },
      [isNumber, onFocus],
    );

    // Default mobile keyboard for numeric inputs. Use "decimal" when the
    // step allows fractions so the keypad shows a comma/period, otherwise
    // "numeric" for whole-number-only fields. Callers can override.
    const resolvedInputMode =
      inputMode ??
      (isNumber
        ? props.step !== undefined && props.step !== 1 && props.step !== "1"
          ? "decimal"
          : "numeric"
        : undefined);

    return (
      <input
        type={type}
        inputMode={resolvedInputMode}
        onFocus={handleFocus}
        className={cn(
          "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
