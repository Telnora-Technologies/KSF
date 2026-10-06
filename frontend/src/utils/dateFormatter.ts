import { calendarDaysAgo } from './dateHelpers'
/**
 * Date and time formatting utilities for messaging features
 */

/**
 * Format a date/time string to message time format (e.g., "10:30 AM")
 */
export const formatMessageTime = (dateString: string): string => {
  const date = new Date(dateString)
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

/**
 * Format a date for conversation list (e.g., "Yesterday", "Monday", "Jan 15")
 */
export const formatConversationDate = (dateString: string): string => {
  const date = new Date(dateString)
  const now = new Date()
  // Calendar days in Nigerian time, not 24-hour blocks.
  const diffDays = calendarDaysAgo(date, now)

  // Today
  if (diffDays === 0) {
    return formatMessageTime(dateString)
  }

  // Yesterday
  if (diffDays === 1) {
    return 'Yesterday'
  }

  // Within last week - show day name
  if (diffDays < 7) {
    return date.toLocaleDateString([], { weekday: 'long' })
  }

  // Older - show date
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

/**
 * Format relative time (e.g., "2 min ago", "1 hour ago")
 */
export const formatRelativeTime = (dateString: string): string => {
  const date = new Date(dateString)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffSeconds = Math.floor(diffMs / 1000)
  const diffMinutes = Math.floor(diffSeconds / 60)
  const diffHours = Math.floor(diffMinutes / 60)
  const diffDays = Math.floor(diffHours / 24)

  if (diffSeconds < 60) {
    return 'Just now'
  }

  if (diffMinutes < 60) {
    return `${diffMinutes} min ago`
  }

  if (diffHours < 24) {
    return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`
  }

  if (diffDays < 7) {
    return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`
  }

  return formatConversationDate(dateString)
}

/**
 * Get date separator text for message grouping (e.g., "Today", "Yesterday", "Monday, Jan 15")
 */
export const getDateSeparatorText = (dateString: string): string => {
  const date = new Date(dateString)
  const now = new Date()
  // Calendar days in Nigerian time, not 24-hour blocks.
  const diffDays = calendarDaysAgo(date, now)

  // Today
  if (diffDays === 0) {
    return 'Today'
  }

  // Yesterday
  if (diffDays === 1) {
    return 'Yesterday'
  }

  // Within last week - show day name
  if (diffDays < 7) {
    return date.toLocaleDateString([], { weekday: 'long' })
  }

  // Older - show full date
  return date.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })
}

/**
 * Check if two dates are on the same day
 */
export const isSameDay = (date1String: string, date2String: string): boolean => {
  const d1 = new Date(date1String)
  const d2 = new Date(date2String)
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  )
}
