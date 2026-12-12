import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl font-medium transition-[background-color,color,border-color,box-shadow,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 active:translate-y-px',
  {
    variants: {
      variant: {
        default: 'border border-transparent bg-primary text-primary-foreground shadow-[0_1px_2px_rgba(37,99,235,0.22)] hover:bg-primary/92 hover:shadow-[0_4px_12px_rgba(37,99,235,0.24)]',
        secondary: 'border border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80',
        outline: 'border border-border bg-card text-foreground shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-primary/35 hover:bg-accent/55',
        ghost: 'text-muted-foreground hover:bg-muted/80 hover:text-foreground',
        destructive: 'border border-transparent bg-destructive text-destructive-foreground shadow-[0_1px_2px_rgba(225,29,72,0.2)] hover:bg-destructive/92',
      },
      size: {
        default: 'h-9 px-3.5 text-[13px]',
        sm: 'h-8 rounded-lg px-2.5 text-xs',
        xs: 'h-7 rounded-lg px-2 text-[11px]',
        lg: 'h-10 rounded-xl px-4 text-[13px] font-semibold',
        icon: 'size-9 px-0',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
)

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild = false, ...props }, ref) => {
  const Comp = asChild ? Slot : 'button'
  return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
})
Button.displayName = 'Button'

export { buttonVariants }
