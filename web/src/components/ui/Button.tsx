import React from 'react';
import { cn } from '../../utils/cn';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg' | 'icon';
  isLoading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', isLoading, children, disabled, ...props }, ref) => {
    const variants = {
      primary: 'btn-primary',
      secondary: 'btn-secondary',
      outline: 'border border-gray-600 text-gray-300 hover:bg-gray-700 hover:text-white',
      ghost: 'hover:bg-gray-700 hover:text-gray-100',
      danger: 'bg-error-500 text-white hover:bg-error-600',
    };

    // Minimum comfortable touch target is ~44px; sm stays slightly under
    // for dense secondary actions but every other size clears it.
    const sizes = {
      sm: 'h-10 px-3 text-xs',
      md: 'h-11 px-4 py-2',
      lg: 'h-12 px-8',
      icon: 'h-11 w-11 p-0 shrink-0',
    };

    return (
      <button
        className={cn(
          'btn',
          variants[variant],
          sizes[size],
          isLoading && 'opacity-75 cursor-not-allowed',
          className
        )}
        disabled={disabled || isLoading}
        ref={ref}
        {...props}
      >
        {isLoading && (
          <svg className="mr-2 h-4 w-4 animate-spin" viewBox="0 0 24 24">
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
              fill="none"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="m4 12a8 8 0 0 1 8-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 0 1 4 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </svg>
        )}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';

export default Button;