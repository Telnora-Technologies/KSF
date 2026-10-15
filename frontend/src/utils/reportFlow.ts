// Filing a report and then alerting people are two separate things: the report
// can be saved while the alert fails. These rules keep the phone honest about it:
//  - "sent" is said only for alerts the server accepted;
//  - when the report is saved but an alert is not, the person is told exactly that
//    and can retry ONLY the alert (the report is never filed twice);
//  - one failed alert does not hide the ones that did go out.

export interface PendingAlert {
  label: string;
  send: () => Promise<unknown>;
}

export interface FlowOutcome {
  sent: string[];
  failed: string[];
  reason: string;
}

// The server's own words for why an alert was refused, without the technical prefix.
export const alertErrorReason = (err: any): string => {
  const raw = err?.data?.message || err?.message || (typeof err?.error === 'string' ? err.error : '') || '';
  const cleaned = String(raw).replace(/^Broadcast failed:\s*/i, '').trim();
  return cleaned || 'the server did not accept it';
};

export function createReportFlow() {
  let saved = false;
  let pending: PendingAlert[] = [];
  const sentAll: string[] = [];

  const runPending = async (): Promise<FlowOutcome> => {
    const results = await Promise.allSettled(pending.map((a) => a.send()));
    const failed: PendingAlert[] = [];
    let reason = '';
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') {
        sentAll.push(pending[i].label);
      } else {
        failed.push(pending[i]);
        if (!reason) reason = alertErrorReason(r.reason);
      }
    });
    pending = failed;
    return { sent: [...sentAll], failed: failed.map((a) => a.label), reason };
  };

  return {
    isSaved: () => saved,
    hasPendingAlerts: () => pending.length > 0,
    // For alerts the server already sent together with the report.
    markSent: (labels: string[]) => {
      sentAll.push(...labels);
    },
    // Saves the report once (a failure throws and nothing is marked saved, so
    // trying again files it for the first time), then sends its alerts.
    // `save` returns the alerts still to send. Calling submit again after the
    // report is saved skips the report and only re-sends alerts that failed.
    async submit(save: () => Promise<PendingAlert[]>): Promise<FlowOutcome> {
      if (!saved) {
        pending = await save();
        saved = true;
      }
      return runPending();
    },
    retryAlerts: runPending,
  };
}

// The message for a report whose alert did not go out. Never says "sent" for it.
export function alertFailureText(o: FlowOutcome): { title: string; message: string } {
  const sentPart = o.sent.length > 0 ? ` Alert sent to: ${o.sent.join(', ')}.` : '';
  return {
    title: 'Report saved, alert NOT sent',
    message:
      `Your report is saved, but the alert to ${o.failed.join(', ')} was NOT sent (${o.reason}). ` +
      `Nobody has been told about it yet.${sentPart} ` +
      'Tap Try again to send only the alert. The report will not be filed twice.',
  };
}

// The title every "your report is safely filed" dialog starts with, so a saved
// report is always unmistakable at a glance.
export const REPORT_SAVED_TITLE = 'Report saved ✓';

export const reportSuccessText = (sent: string[]): string =>
  'Your report is saved' + (sent.length > 0 ? `. Alert sent to: ${sent.join(', ')}` : '.');

// Shown when the report is saved but something went wrong afterwards and the app
// cannot say whether the alert went out. Leads with the one fact that is certain.
export const REPORT_SAVED_ALERT_UNKNOWN_TEXT =
  'Your report is saved - you do not need to file it again. The app could not confirm whether the alert went out, so check Incident History to confirm, or resend the alert from there.';

// How many people an emergency alert reached, from the server's answer. Alerts
// from the field are addressed to named people, so the count is real; an Admin's
// alert to everyone has no list, so no number is claimed.
// A request that never got a response back (dropped connection, timeout) looks
// identical, at the call site, to one the server actually refused - but the
// server may well have already saved it. `axiosBaseQuery` (state/features/
// apiSlice.ts) leaves `status` undefined in exactly this case, and only this
// case; a real refusal always carries the server's own numeric status.
const isAmbiguousFailure = (err: any): boolean => err?.status === undefined;

// What to tell the reporter when saving the report itself (not just an alert)
// throws. A real refusal means it was never filed - safe to say so and to
// retry. A response that never arrived means the phone genuinely does not
// know whether the report was filed - saying "failed" there would be a guess,
// and telling them to "try again" risks filing the same report twice.
export function saveFailureText(err: any): { title: string; message: string } {
  if (isAmbiguousFailure(err)) {
    return {
      title: 'Could not confirm the report was received',
      message:
        "The phone did not get an answer back from the server, so it can't tell whether the report was saved. " +
        'Check Incident History before submitting again, so it is not filed twice.',
    };
  }
  return { title: 'Error', message: 'Failed to report incident. Please try again.' };
}

export const reachedText = (response: any): string => {
  const n = response?.data?.targets?.length;
  return typeof n === 'number' && n > 0 ? `Alert sent to ${n} ${n === 1 ? 'person' : 'people'}.` : 'Alert sent.';
};

// Who an emergency alert reaches, by the role the sender is using.
// The four Transport roles are not reached through M&E any more (M&E has no access to transport).
const TRANSPORT_ROLES = ['transport_lead', 'transport_dispatcher', 'transport_coordinator', 'transport_conductor'];

export const emergencyReach = (role: string | null | undefined): string => {
  if (role === 'admin') return 'everyone';
  if (role && TRANSPORT_ROLES.includes(role)) return "your team, your team lead, your operation's Gideon, plus Admin and QRF";
  if (role === 'gideon') return 'the people on your operation, plus Admin, QRF and M&E';
  return "your team, your team lead, your operation's Gideon, plus Admin, QRF and M&E";
};
