import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const iconBadgeVariants = cva(
  'inline-grid shrink-0 place-items-center rounded-xl border transition-colors',
  {
    variants: {
      tone: {
        blue: 'border-blue-100 bg-blue-50/90 text-blue-600 dark:border-blue-900/60 dark:bg-blue-950/60 dark:text-blue-400',
        emerald: 'border-emerald-100 bg-emerald-50/90 text-emerald-600 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-400',
        indigo: 'border-indigo-100 bg-indigo-50/90 text-indigo-600 dark:border-indigo-900/60 dark:bg-indigo-950/60 dark:text-indigo-400',
        amber: 'border-amber-100 bg-amber-50/90 text-amber-600 dark:border-amber-900/60 dark:bg-amber-950/60 dark:text-amber-400',
        rose: 'border-rose-100 bg-rose-50/90 text-rose-600 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-400',
        teal: 'border-teal-100 bg-teal-50/90 text-teal-600 dark:border-teal-900/60 dark:bg-teal-950/60 dark:text-teal-400',
        slate: 'border-border/70 bg-muted/70 text-muted-foreground',
      },
      size: {
        sm: 'size-8 rounded-lg',
        md: 'size-10 rounded-xl',
        lg: 'size-11 rounded-2xl',
      },
    },
    defaultVariants: {
      tone: 'blue',
      size: 'md',
    },
  },
)

export interface IconBadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof iconBadgeVariants> {}

export function IconBadge({ className, tone, size, children, ...props }: IconBadgeProps) {
  return (
    <span className={cn(iconBadgeVariants({ tone, size }), className)} aria-hidden="true" {...props}>
      {children}
    </span>
  )
}
