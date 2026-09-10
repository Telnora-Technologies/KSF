interface Message {
  sender_id: number;
  created_at: string;
}

/**
 * Determines if an avatar should be shown for a message
 * Avatars are shown for the first message in a group from the same sender
 */
export const shouldShowAvatar = (
  currentMessage: Message,
  previousMessage?: Message,
  nextMessage?: Message
): boolean => {
  // Always show avatar if no previous message
  if (!previousMessage) return true;
  
  // Show avatar if sender changed
  if (previousMessage.sender_id !== currentMessage.sender_id) return true;
  
  // Show avatar if there's a significant time gap (more than 5 minutes)
  const currentTime = new Date(currentMessage.created_at).getTime();
  const previousTime = new Date(previousMessage.created_at).getTime();
  const timeDiff = currentTime - previousTime;
  
  return timeDiff > 5 * 60 * 1000; // 5 minutes
};

/**
 * Determines if messages should be grouped together visually
 */
export const shouldGroupWithPrevious = (
  currentMessage: Message,
  previousMessage?: Message
): boolean => {
  if (!previousMessage) return false;
  
  // Don't group if different senders
  if (previousMessage.sender_id !== currentMessage.sender_id) return false;
  
  // Don't group if more than 2 minutes apart
  const currentTime = new Date(currentMessage.created_at).getTime();
  const previousTime = new Date(previousMessage.created_at).getTime();
  const timeDiff = currentTime - previousTime;
  
  return timeDiff <= 2 * 60 * 1000; // 2 minutes
};

/**
 * Groups messages by date for display
 */
export const groupMessagesByDate = (messages: Message[]): { date: string; messages: Message[] }[] => {
  const groups: { [key: string]: Message[] } = {};
  
  messages.forEach(message => {
    const date = new Date(message.created_at).toDateString();
    if (!groups[date]) {
      groups[date] = [];
    }
    groups[date].push(message);
  });
  
  return Object.entries(groups).map(([date, messages]) => ({
    date,
    messages: messages.sort((a, b) => 
      new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    )
  }));
};