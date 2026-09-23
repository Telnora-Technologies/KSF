import { AppNotification } from '../types';

// Every broadcast recipient gets a real server notification row
// (pkg/Broadcast/usecase.BroadCastMessage -> CreateNotificationsBulkTx, type
// 'broadcast', reference_id = the broadcast's id) — so a broadcast's read
// state lives on the server, the same as any other notification, and does
// not need a second, phone-only copy of it. This finds that row for a given
// broadcast, so the unread count and the "read" mark on a broadcast come from
// one place instead of two that can disagree.
export function findBroadcastNotification(
  broadcastId: number,
  appNotifications: AppNotification[] | undefined
): AppNotification | undefined {
  return appNotifications?.find((n) => n.type === 'broadcast' && n.reference_id === broadcastId);
}
