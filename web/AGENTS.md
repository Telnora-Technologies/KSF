# AGENTS.md

This file contains guidelines for agentic coding assistants working on this repository.

## Build / Lint / Test Commands

```bash
npm run dev          # Start development server (Vite on port 5173)
npm run build        # Build for production
npm run lint         # Run ESLint
npm run preview      # Preview production build locally
```

**Note:** This project does not currently have a test suite configured. No test files or testing frameworks (Jest/Vitest) are set up.

---

## Project Overview

- **Stack:** React 18 + TypeScript + Vite + Tailwind CSS
- **Styling:** Tailwind CSS with custom theme
- **Icons:** Lucide React
- **Routing:** React Router DOM v7
- **State Management:** React Context API (AuthContext) + hooks
- **API:** Centralized API client with Supabase integration
- **Type Safety:** Strict TypeScript enabled

---

## Code Style Guidelines

### Imports

Organize imports in this order:
1. React imports
2. External libraries
3. Internal imports (grouped by folder: hooks, components, services, types, pages)

```tsx
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import Button from '../components/ui/Button';
import { apiClient } from '../services/api';
```

### Components

- Use functional components with TypeScript: `const Component: React.FC<PropsType> = () => { ... }`
- Use `React.forwardRef` for components that need to expose a ref
- Always set `displayName` for forwarded components
- Destructure props at the function signature

```tsx
const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, children, ...props }, ref) => {
    return <button ref={ref} {...props}>{children}</button>;
  }
);
Button.displayName = 'Button';
```

### Type Definitions

- Define interfaces for component props extending appropriate HTML attributes
- Define types in `src/types/index.ts` for shared types
- Use strict TypeScript types (no `any` unless absolutely necessary)

```tsx
interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary';
  isLoading?: boolean;
}
```

### Styling

- Use `cn()` utility from `src/utils/cn.ts` for conditional class merging
- Prefer Tailwind CSS utility classes over custom CSS
- Custom Tailwind colors: `primary-500`, `success-500`, `warning-500`, `error-500`

```tsx
import { cn } from '../../utils/cn';

<div className={cn('base-classes', condition && 'conditional-classes', className)} />
```

### State & Hooks

- Use `useState` for local component state
- Use `useEffect` for side effects, always include cleanup function if needed
- Use `useCallback` for memoized callbacks passed to children
- Create custom hooks in `src/hooks/` for reusable logic
- Access context via custom hooks (e.g., `useAuth`)

```tsx
const handleSubmit = useCallback(async () => {
  // logic
}, [dependencies]);
```

### API Integration

- All API calls go through `src/services/api.ts`
- Import specific API groups: `authApi`, `adminApi`, `unitsApi`, etc.
- API returns `{ success: boolean; data: T }` pattern
- Handle errors with try-catch, show user-friendly messages

```tsx
import { authApi } from '../services/api';

try {
  const response = await authApi.login(credentials);
  if (response.success) { /* handle */ }
} catch (error) {
  // handle error
}
```

### Error Handling

- Validate user inputs before API calls
- Provide clear error messages for authentication failures
- Log errors to console for debugging
- Show inline errors in forms

```tsx
if (!username || !password) {
  setError('Please fill in all fields');
  return;
}
```

### Naming Conventions

- Components: PascalCase (`UserProfile`, `Button`)
- Hooks: camelCase with `use` prefix (`useAuth`, `useModal`)
- Variables: camelCase (`isLoading`, `userName`)
- Constants: UPPER_SNAKE_CASE only for module-level constants (`MOCK_CAMERAS`)
- API functions: camelCase matching resource (`getAllUsers`, `createUser`)

### File Structure

```
src/
  components/
    ui/           # Reusable UI components
    layout/       # Layout components
    modals/       # Modal components
    dashboard/    # Dashboard-specific components
  contexts/       # React contexts
  hooks/          # Custom hooks
  pages/          # Page components
    admin/
    access-control/
  services/       # API layer
  types/          # TypeScript type definitions
  utils/          # Utility functions
```

### Routing

- Protected routes use `ProtectedRoute` component with `requiredRole`
- Roles: `'admin' | 'surveillance' | 'access_control'`
- Use `Navigate` for redirects, not `window.location` (except in auth flows)

```tsx
<Route 
  path="/admin" 
  element={
    <ProtectedRoute requiredRole="admin">
      <AdminLayout />
    </ProtectedRoute>
  } 
/>
```

### ESLint Rules

The project uses TypeScript ESLint with React rules. Key rules enforced:
- No unused locals/parameters
- React hooks rules
- React refresh for HMR
- No fallthrough cases in switch statements

### Additional Notes

- No test suite currently exists - tests should be added for critical components
- Images served from public folder (`/logoksf.png`)
- API proxy configured to backend at `http://34.243.163.67:1000`
- Token storage: localStorage (if "Remember Me") or sessionStorage
- All dates should use ISO string format from API
