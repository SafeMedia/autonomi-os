import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { cn } from "utils/cn";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1020] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      size: {
        default: "h-9 px-3.5",
        icon: "h-9 w-9",
        lg: "h-10 rounded-md px-5",
        sm: "h-8 rounded-md px-3",
      },
      variant: {
        default: "bg-cyan-400 text-slate-950 hover:bg-cyan-300",
        destructive: "bg-red-500 text-white hover:bg-red-400",
        ghost: "text-slate-200 hover:bg-white/10",
        link: "text-cyan-300 underline-offset-4 hover:underline",
        outline:
          "border border-solid border-white/15 bg-white/[0.06] text-slate-100 hover:bg-white/[0.12]",
        secondary: "bg-white/10 text-slate-100 hover:bg-white/15",
      },
    },
  }
);

export interface ButtonProps
  extends
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ asChild: _asChild = false, className, size, variant, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ size, variant }), className)}
      type="button"
      {...props}
    />
  )
);
Button.displayName = "Button";

export { Button, buttonVariants };
