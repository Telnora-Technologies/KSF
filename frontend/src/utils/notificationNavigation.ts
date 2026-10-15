import { UserRole } from '../types';
import { canAccessScreen } from './rolePermissions';

/**
 * Where tapping a notification should go, for the recipient's own role.
 *
 * Every notification carries a `reference_type` saying what it's about
 * (an incident, a shift, a roster change, ...), but the person who receives
 * it can be almost any role, and several of the screens that would show
 * "the thing" are only reachable by some roles (e.g. only Admin/M&E can open
 * the operation roster screen). Sending someone to a screen they're not
 * allowed on would just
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
 * B13b: real exceptions where a per-item screen already exists (or was
 * just built) and the id is known - these deep-link straight to the exact
 * item instead of the general screen: a QRF team member's own incident
 * detail screen (qrfIncidentDetail), Admin/M&E's report-review modal
 * (reports, via ?id= - AdminReportsScreen looks the incident's operation up
 * on its own), a bulk-import job's own progress/result view (bulkOperations,
 * via ?id=), a Gideon's own "operation" notification (operationRoster,
 * via ?opId= - the operation's own id, which this notification always
 * carries; owner approved giving Gideon read-only access to this
 * Admin/M&E screen for this purpose, 2026-09-28), and a shift notification
 * (shiftDetail, via ?id= - the shift's own id; reachable by any role since
 * the screen only ever shows the caller's own shift), Gideon's own copy
 * of a "roster changed" notification (operationRoster, via ?opId= - same
 * screen and reasoning as 'operation' above), and a transport alert
 * escalation (transportAlertsTasks, via ?id= - always a real alert id,
 * always to a Transport Lead). The Transport shift/handover feature was
 * removed entirely (owner decision, 2026-09-28: Transport doesn't use
 * shifts in real life), so that notification type has nowhere to go
 * anymore. The affected person's own copy of a roster-change notification
 * still has nowhere to go either - no roster-viewing screen exists for an
 * ordinary person at all yet, a real, undecided feature, not guessed at
 * here.
 */
export const getNotificationRoute = (referenceType: string | undefined, role: UserRole | undefined | null, referenceId?: number): string => {
  if (!role) return '/(app)/dashboard';

  switch (referenceType) {
    case 'sec_action':
    case 'sec_meeting':
    case 'sec_notice':
      // Secretariat: an action given to the person, a meeting invitation, a notice. "For you" is open to every role.
      return '/(app)/secMyWork';
    case 'sec_document':
      // The Secretary keeps her own Letters screen. Everybody else (the Admin included) is a recipient: the letter opens
      // in "Letters for me" (secMyLetters is open to every role).
      if (canAccessScreen(role, 'secLetters')) return '/(app)/secLetters';
      return referenceId ? `/(app)/secMyLetters?id=${referenceId}` : '/(app)/secMyLetters';
    case 'sec_register':
      // A letter passed to the person (anyone), or a reminder to the Secretary.
      return canAccessScreen(role, 'secRegister') ? '/(app)/secRegister' : '/(app)/secMyWork';
    case 'finance_advance':
      // Finance: a Finance holder opens the advance itself. There is no "My advances" screen any more (owner decision
      // 2026-10-15), so an old advance notice kept by anybody else just opens the dashboard. The notice never carries an amount.
      if (canAccessScreen(role, 'financeAdvances') && referenceId) {
        return `/(app)/financeAdvances?id=${referenceId}`;
      }
      return '/(app)/dashboard';
    case 'finance_digest':
      // The Finance holders' private morning notice: opens the Warnings screen.
      return canAccessScreen(role, 'financeWarnings') ? '/(app)/financeWarnings' : '/(app)/dashboard';
    case 'finding':
      // A problem the system found by itself (Admin only): open the Problems screen on that one.
      if (referenceId && canAccessScreen(role, 'findings')) {
        return `/(app)/findings?id=${referenceId}`;
      }
      return canAccessScreen(role, 'findings') ? '/(app)/findings' : '/(app)/dashboard';
    case 'morning_summary':
      // The daily morning summary (Admin only): opens the Problems screen, which has the "Today" section at the top.
      return canAccessScreen(role, 'findings') ? '/(app)/findings' : '/(app)/dashboard';
    case 'chat_message':
      // The chat screen is reachable by every role (see canAccessScreen).
      return '/(app)/chat';
    case 'incident':
      if (role === 'quick_response' && referenceId && canAccessScreen(role, 'qrfIncidentDetail')) {
        return `/(app)/qrfIncidentDetail?id=${referenceId}`;
      }
      if (referenceId && canAccessScreen(role, 'reports')) {
        return `/(app)/reports?id=${referenceId}`;
      }
      return canAccessScreen(role, 'reports') ? '/(app)/reports' : '/(app)/dashboard';
    case 'shift':
      // 'schedule' was never a real screen name anywhere in this file's own
      // allowed-screens lists, so this always fell through to the dashboard
      // regardless of role - found while building the real fix. Deep-links
      // to the caller's own shift now (shiftDetail, reachable by any role -
      // see canAccessScreen's bypass); a shift-cancelled notification
      // carries no id (the shift no longer exists to open), so that one
      // still correctly falls back to the dashboard.
      if (referenceId) {
        return `/(app)/shiftDetail?id=${referenceId}`;
      }
      return '/(app)/dashboard';
    case 'routine_check_request':
      // Someone asked this person for a routine check; the reference id is the request's own id.
      // The screen opens the send form already linked to that request (and says so when it is
      // already answered or expired). Reachable by every role (see canAccessScreen).
      return referenceId ? `/(app)/routineCheck?requestId=${referenceId}` : '/(app)/routineCheck';
    case 'routine_check':
      // A routine check that was answered, or that reported an issue; the reference id is the check itself.
      // The Routine Check screen is reachable by every role. It opens the day of that check and highlights it
      // (and just opens the screen when the check is not found).
      return referenceId ? `/(app)/routineCheck?checkId=${referenceId}` : '/(app)/routineCheck';
    case 'left_area':
    case 'gone_quiet':
      // Someone checked in left (or is back in) the venue circle; the reference id
      // is the operation, and the Operation Map shows where everybody is now.
      return referenceId ? `/(app)/operationMap?opId=${referenceId}` : '/(app)/operationMap';
    case 'bulk_import_job':
      if (referenceId && canAccessScreen(role, 'bulkOperations')) {
        return `/(app)/bulkOperations?id=${referenceId}`;
      }
      return canAccessScreen(role, 'bulkOperations') ? '/(app)/bulkOperations' : '/(app)/dashboard';
    case 'parking_zone_full':
    case 'parking_zone':
      // A parking zone filled (or reopened), or the person was put on a zone: the Traffic
      // Unit's zone screen (route 'map' for that role) shows every zone's count and where cars can go.
      return role === 'traffic_unit' && canAccessScreen(role, 'map') ? '/(app)/map' : '/(app)/dashboard';
    case 'transport_alert':
      // An escalation notification always carries the real alert's own id
      // and only ever goes to a Transport Lead (see notifyTransportLeads,
      // pkg/transport/usecase) - deep-links straight to it now instead of
      // the general Alerts & Tasks screen; that screen fetches the one
      // alert independently by id, since it might not belong to whichever
      // program happens to be "active" right now.
      if (referenceId && canAccessScreen(role, 'transportAlertsTasks')) {
        return `/(app)/transportAlertsTasks?id=${referenceId}`;
      }
      return canAccessScreen(role, 'transportAlertsTasks') ? '/(app)/transportAlertsTasks' : '/(app)/dashboard';
    case 'transport_message':
      // A route's Info/Urgent update, sent to the sender's whole transport
      // team (pkg/transport/usecase SubmitMessage) - always carries the
      // route's own id. Conductors have no route detail screen of their own
      // (see rolePermissions.ts - "My Vehicle" is dashboard-only), so they
      // correctly fall back to the dashboard rather than guessing at one.
      if (referenceId && canAccessScreen(role, 'transportRouteDetail')) {
        return `/(app)/transportRouteDetail?routeId=${referenceId}`;
      }
      return '/(app)/dashboard';
    case 'shift_handover':
      // The Transport shift/handover feature was removed entirely (owner
      // decision, 2026-09-28: Transport doesn't use shifts in real life) -
      // no screen exists for this anymore. Kept as a safe fallback in case
      // an old, already-created notification of this type still exists.
      return '/(app)/dashboard';
    case 'operation':
      // Every "operation" notification today goes to that operation's
      // Gideon, and always carries the operation's own id - deep-link
      // straight to its roster (read-only for Gideon; see rolePermissions.ts).
      if (referenceId && canAccessScreen(role, 'operationRoster')) {
        return `/(app)/operationRoster?opId=${referenceId}`;
      }
      return '/(app)/dashboard';
    case 'special_role_assignment':
      // Fires two ways: the affected person's own copy ("you were added/
      // removed/made lead"), and the operation's Gideon's copy ("your
      // roster changed") - both used to carry the roster row's own id, not
      // the operation's, a real bug (fixed server-side, 2026-09-28). Only
      // Gideon's copy has anywhere real to go today: operationRoster, the
      // same read-only access just given them for 'operation' above. The
      // affected person themselves still has no roster-viewing screen at
      // all - deliberately not guessed at here; falls back to the dashboard
      // until that's a real, decided feature.
      if (referenceId && canAccessScreen(role, 'operationRoster')) {
        return `/(app)/operationRoster?opId=${referenceId}`;
      }
      return '/(app)/dashboard';
    default:
      return '/(app)/dashboard';
  }
};
