import * as React from 'react'
import { CaretDown } from '@phosphor-icons/react'
import { cn } from '@/lib/utils'

export const NativeSelect = React.forwardRef<HTMLSelectElement, React.ComponentProps<'select'>>(({ className, children, ...props }, ref) => <div className="relative">
  <select ref={ref} className={cn('h-9 w-full min-w-0 cursor-pointer appearance-none rounded-xl border border-input bg-card px-3 pr-8 text-[13px] text-foreground outline-none transition-[border-color,box-shadow,background-color] duration-150 hover:border-border/90 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:bg-muted/70 disabled:opacity-60', className)} {...props}>{children}</select>
  <CaretDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
</div>)
NativeSelect.displayName = 'NativeSelect'
