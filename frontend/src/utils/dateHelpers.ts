/**
 * Formats a timestamp for message display
 */
export const formatMessageTime = (timestamp: string): string => {
  const date = new Date(timestamp);
  const now = new Date();
  const diffInMs = now.getTime() - date.getTime();
  const diffInMinutes = Math.floor(diffInMs / (1000 * 60));
  const diffInHours = Math.floor(diffInMinutes / 60);
  const diffInDays = Math.floor(diffInHours / 24);

  // Less than 1 minute ago
  if (diffInMinutes < 1) {
    return 'now';
  }

  // Less than 1 hour ago
  if (diffInMinutes < 60) {
    return `${diffInMinutes}m`;
  }

  // Less than 24 hours ago
  if (diffInHours < 24) {
    return `${diffInHours}h`;
  }

  // Less than 7 days ago
  if (diffInDays < 7) {
    return `${diffInDays}d`;
  }

  // More than 7 days ago - show date
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
};

/**
 * How many calendar days ago a moment was, in Nigerian time (UTC+1, no daylight saving).
 * Counting whole 24-hour blocks instead labelled 23:30 last night as "Today" the
 * next morning.
 */
export const calendarDaysAgo = (date: Date, now: Date = new Date()): number => {
  const dayNumber = (d: Date) => Math.floor((d.getTime() + 60 * 60 * 1000) / (24 * 60 * 60 * 1000));
  return dayNumber(now) - dayNumber(date);
};

/**
 * Formats a full date for conversation headers
 */
export const formatConversationDate = (timestamp: string): string => {
  const date = new Date(timestamp);
  const now = new Date();
  const diffInDays = calendarDaysAgo(date, now);

  if (diffInDays === 0) {
    return 'Today';
  }

  if (diffInDays === 1) {
    return 'Yesterday';
  }

  if (diffInDays < 7) {
    return date.toLocaleDateString('en-US', { weekday: 'long' });
  }

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
};

/**
 * Formats timestamp for detailed view
 */
export const formatDetailedTime = (timestamp: string): string => {
  const date = new Date(timestamp);
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
};

/**
 * Checks if two time ranges overlap.
 * Logic: (start1 < end2) && (end1 > start2)
 */
export const areRangesOverlapping = (
  start1: Date,
  end1: Date,
  start2: Date,
  end2: Date
): boolean => {
  return start1 < end2 && end1 > start2;
};