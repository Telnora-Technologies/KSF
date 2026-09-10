interface User {
  id?: number;
  firstname?: string;
  lastname?: string;
  photo?: string;
}

/**
 * Gets the avatar URL for a user with fallback
 */
export const getUserAvatarUrl = (user?: User, size: number = 40): string => {
  if (user?.photo) {
    return user.photo;
  }
  
  // Fallback to generated avatar based on user ID
  const userId = user?.id || 0;
  return `https://i.pravatar.cc/${size}?u=${userId}`;
};

/**
 * Gets the display name for a user
 */
export const getUserDisplayName = (user?: User): string => {
  if (!user) return 'Unknown User';
  
  const firstName = user.firstname?.trim() || '';
  const lastName = user.lastname?.trim() || '';
  
  if (firstName && lastName) {
    return `${firstName} ${lastName}`;
  }
  
  if (firstName) {
    return firstName;
  }
  
  if (lastName) {
    return lastName;
  }
  
  return `User ${user.id || 'Unknown'}`;
};

/**
 * Gets initials for a user (for avatar fallback)
 */
export const getUserInitials = (user?: User): string => {
  if (!user) return 'U';
  
  const firstName = user.firstname?.trim() || '';
  const lastName = user.lastname?.trim() || '';
  
  const firstInitial = firstName.charAt(0).toUpperCase();
  const lastInitial = lastName.charAt(0).toUpperCase();
  
  if (firstInitial && lastInitial) {
    return `${firstInitial}${lastInitial}`;
  }
  
  if (firstInitial) {
    return firstInitial;
  }
  
  if (lastInitial) {
    return lastInitial;
  }
  
  return 'U';
};