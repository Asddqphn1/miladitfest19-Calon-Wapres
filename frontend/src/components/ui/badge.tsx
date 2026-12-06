import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'border-[#CFE1DA] bg-mint-tint text-sage-hover',
        success: 'border-[#CBE0D7] bg-mint-soft text-sage-hover',
        warning: 'border-highlight/70 bg-highlight-soft text-highlight-foreground',
        danger: 'border-rose-200 bg-rose-50 text-rose-700',
        neutral: 'border-line bg-mint-tint text-ink-secondary',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
