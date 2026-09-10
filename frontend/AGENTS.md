# AGENTS.md

This file contains instructions for agentic coding agents working in this React Native/Expo codebase.

## Project Overview

This is a React Native 0.79.6 application built with Expo SDK 53, using Expo Router v5 for file-based routing, Redux Toolkit for state management, and RTK Query for data fetching. The app implements a sophisticated role-based access control system with 11 different user roles.

## Available Commands

```bash
# Development
npm run dev              # Start Expo development server
npm run android          # Run on Android device/emulator
npm run ios              # Run on iOS device/simulator
npm run build:web        # Build for web platform

# Code Quality
npm run lint             # Run ESLint
npx tsc --noEmit         # Type check (strict mode enabled)
npx eslint . --fix       # Fix auto-fixable lint issues
npx prettier --write .   # Format all files with Prettier

# Testing (not implemented - needs setup)
# npm test                              # Run all tests (when Jest is added)
# npm test -- MyComponent.test.tsx      # Run specific test file
# npm test -- --testNamePattern="pattern"  # Run tests matching pattern
# npm test -- --watch                   # Run tests in watch mode
```

**Testing Framework:** Currently not configured. Recommended setup: Jest + React Native Testing Library. Add to devDependencies: `jest`, `@testing-library/react-native`, `@testing-library/jest-native`.

## Project Structure

```
/app                    # Expo Router pages (file-based routing)
├── (app)/              # Authenticated app pages (role-based tabs)
├── (auth)/             # Authentication pages
└── _layout.tsx         # Root layout with navigation logic
/src
├── features/           # Feature-based modules
│   ├── admin/          # Admin functionality
│   ├── auth/           # Authentication screens
│   ├── gideon/          # Gideon role screens
│   ├── [role]/        # Other role-specific screens
│   └── shared/         # Shared components
├── state/              # Redux store and slices
├── api/                # API client and types
├── theme/              # Theme configuration
└── types/              # TypeScript type definitions
```

## Code Style Guidelines

### Formatting (Prettier)
- **Indentation:** 2 spaces, no tabs
- **Quotes:** Single quotes for strings
- **Semicolons:** No trailing semicolons
- **Brackets:** Bracket spacing enabled

### Naming Conventions
- **Files:** PascalCase for components (e.g., `LoginScreen.tsx`)
- **Components:** PascalCase
- **Variables/Functions:** camelCase
- **Constants:** UPPER_SNAKE_CASE
- **Types/Interfaces:** PascalCase

### Import Organization
Always organize imports in this specific order:

```typescript
// 1. React/React Native imports
import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';

// 2. Expo imports
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

// 3. Third-party libraries
import { useSelector, useDispatch } from 'react-redux';
import axios from 'axios';

// 4. Local imports (relative paths)
import { theme } from '../../../theme/theme';
import { SomeType } from '../../../types';
import { SomeComponent } from '../../../features/shared';
```

## Architecture Patterns

### Feature-Based Structure
- Each feature should have its own `screens/` directory
- Shared components go in `/src/features/shared/`
- Types are centralized in `/src/types/index.ts`
- API endpoints managed via RTK Query in `/src/api/`

### Role-Based Architecture
The app supports 11 roles with different tab configurations:
- `admin`, `gideon`, `unit_head`, `team_member`, `monitoring_evaluation`
- `surveillance`, `traffic_unit`, `crowd_control`, `access_control`, `quick_response`

Navigation logic is in `/app/(app)/_layout.tsx`.

### State Management
- **Redux Toolkit** for global state
- **RTK Query** for data fetching
- **Redux Persist** for auth state persistence
- **Automatic token injection** for API calls

## Error Handling Patterns

Always use this pattern for API calls:

```typescript
try {
  const response = await apiFunction();
  // Handle success
} catch (error) {
  if (axios.isAxiosError(error) && error.response) {
    throw new Error(error.response.data.message || 'Default error message');
  }
  throw new Error('Generic error message');
}
```

## Theme System

Use the centralized theme from `/src/theme/theme.ts`:
- Dark theme focused (background: `#1C1F24`)
- Semantic color naming
- Consistent spacing and typography tokens
- Import as: `import { theme } from '../../../theme/theme';`

## API Configuration

- **Base URL:** `https://api.koinoniaspecialforces.com/api/v1`
- **Authentication:** JWT with automatic token refresh
- **Client:** Axios with RTK Query
- **Interceptors:** Request/response logging enabled
`
## TypeScript Configuration~

- **Strict mode** enabled
- **Path aliasing:** `@/*` maps to `./`
- **Type checking:** Run `npx tsc --noEmit` to check types

## UI Patterns

### Common Components
- Use `SafeAreaView` from `react-native-safe-area-context`
- Loading states with `ActivityIndicator`
- Floating action buttons for AI chat functionality
- Consistent spacing and typography via theme

### Navigation
- **Expo Router** for file-based routing
- **Role-based** tab navigation
- **Deep linking** support enabled

## Development Notes

- **Environment:** Uses Expo CLI with EAS Build
- **Platforms:** Supports web, iOS, and Android
- **Environment variables:** Use `.env` files (gitignored)
- **Maps:** Google Maps integration available
- **Storage:** AsyncStorage for secure data persistence

## Security Best Practices

- JWT token management with automatic refresh
- Request/response interceptors for logging
- Input validation on all forms
- Secure storage with AsyncStorage
- TypeScript strict mode for type safety

## When Adding New Features

1. Create feature directory under `/src/features/[featureName]/`
2. Add screens in `screens/` subdirectory
3. Update types in `/src/types/` if needed
4. Add API endpoints to RTK Query if required
5. Update navigation if adding new routes
6. Follow the established import organization
7. Use theme tokens for all styling
8. Implement proper error handling
9. Test on all target platforms

## Important Files to Reference

- `/app/(app)/_layout.tsx` - Navigation and role-based routing
- `/src/state/authSlice.ts` - Authentication state management
- `/src/api/apiSlice.ts` - API client configuration
- `/src/theme/theme.ts` - Theme tokens and colors
- `/src/types/index.ts` - Centralized type definitions