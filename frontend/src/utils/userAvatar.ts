interface User {
  id?: number;
  firstname?: string;
  lastname?: string;
  photo?: string;
}

// G10: this used to build the fallback as `https://i.pravatar.cc/{size}?u=${userId}`
// - the person's own internal database id, sent as part of a public web
// address to an outside image service, every single time someone with no
// real photo appeared anywhere in the app. The fallback is now one fixed,
// generic placeholder with nothing person-specific in it at all - everyone
// without a photo gets the same neutral image instead of a "personalized"
// one that quietly handed their internal id to a third party.
export const FALLBACK_AVATAR_URL = 'https://i.pravatar.cc/150?u=default-avatar';

/**
 * Gets the avatar URL for a user with fallback
 */
export const getUserAvatarUrl = (user?: User, size: number = 40): string => {
  if (user?.photo) {
    return user.photo;
  }
  return FALLBACK_AVATAR_URL;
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