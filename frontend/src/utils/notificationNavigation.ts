import { UserRole } from '../types';
import { canAccessScreen } from './rolePermissions';

/**
 * Where tapping a notification should go, for the recipient's own role.
 *
 * Every notification carries a `reference_type` saying what it's about
 * (an incident, a shift, a roster change, ...), but the person who receives
 * it can be almost any role, and several of the screens that would show
 * "the thing" are only reachable by some roles (e.g. only Admin/M&E can open
 * the operation roster screen; only a transport lead can open the shift
 * roster). Sending someone to a screen they're not allowed on would just
 * bounce them straight to the dashboard anyway (see the route guard in
 * app/(app)/_layout.tsx), so that check is done here first, and the
 * dashboard — always reachable, and already the closest thing to "your own
 * operation" for a Gideon — is the fallback for every case where there is no
 * screen this particular role can actually open for that reference type.
 *
 * This intentionally opens the general screen for the topic (the reports
 * list, the schedule, the transport alerts screen), not the one specific
 * item — jumping straight to one exact report/alert/shift needs a
 * per-role detail screen that doesn't exist yet for most roles.
 *
 * B13b: one real exception - a QRF team member already has a genuine
 * per-incident detail screen (qrfIncidentDetail) used elsewhere in the app,
 * so an incident notification for that role goes straight to the exact
 * report instead of the general list, when the id is known.
 */
export const getNotificationRoute = (referenceType: string | undefined, role: UserRole | undefined | null, referenceId?: number): string => {
  if (!role) return '/(app)/dashboard';

  switch (referenceType) {
    case 'chat_message':
      // The chat screen is reachable by every role (see canAccessScreen).
      return '/(app)/chat';
    case 'incident':
      if (role === 'quick_response' && referenceId && canAccessScreen(role, 'qrfIncidentDetail')) {
        return `/(app)/qrfIncidentDetail?id=${referenceId}`;
      }
      return canAccessScreen(role, 'reports') ? '/(app)/reports' : '/(app)/dashboard';
    case 'shift':
      return canAccessScreen(role, 'schedule') ? '/(app)/schedule' : '/(app)/dashboard';
    case 'bulk_import_job':
      return canAccessScreen(role, 'bulkOperations') ? '/(app)/bulkOperations' : '/(app)/dashboard';
    case 'transport_alert':
      return canAccessScreen(role, 'transportAlertsTasks') ? '/(app)/transportAlertsTasks' : '/(app)/dashboard';
    case 'shift_handover':
      return canAccessScreen(role, 'transportShiftRoster') ? '/(app)/transportShiftRoster' : '/(app)/dashboard';
    case 'operation':
      // Every "operation" notification today goes to that operation's
      // Gideon, and Gideon's own dashboard already shows their operation —
      // there's no separate operation-detail screen Gideon can open.
      return '/(app)/dashboard';
    case 'special_role_assignment':
      // The roster screen needs the operation's id, which this notification
      // doesn't carry (only the roster row's own id) — and the person it's
      // about (the one who was added/removed/made lead) is almost never
      // Admin or M&E, the only roles allowed on that screen anyway.
      return '/(app)/dashboard';
    default:
      return '/(app)/dashboard';
  }
};
