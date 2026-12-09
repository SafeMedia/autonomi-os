import * as React from "react";
import { cn } from "utils/cn";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        "flex h-9 w-full rounded-md border border-solid border-white/15 bg-black/30 px-3 py-1.5 text-[13px] text-slate-100 placeholder:text-slate-500 focus-visible:border-cyan-400 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      type={type}
      {...props}
    />
  )
);
Input.displayName = "Input";

export { Input };
