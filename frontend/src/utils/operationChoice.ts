export interface OperationOption {
  id: number;
  name: string;
  venue?: string;
  event_date?: string;
}

// number = the operation the reporter picked; null = they cancelled (the
// report is not sent). There is no "send without an operation".
export type OperationChoice = number | null;

interface ChoiceRequest {
  options: OperationOption[];
  resolve: (choice: OperationChoice) => void;
}

type Listener = (request: ChoiceRequest) => void;

let listener: Listener | null = null;

// The popup registers itself here once it is mounted in the app layout.
export const registerOperationChoiceHost = (l: Listener): (() => void) => {
  listener = l;
  return () => {
    if (listener === l) listener = null;
  };
};

// Set on a failed report's error once the app has already told the reporter why
// it was refused, so the screen does not stack a second, vaguer popup on top.
export const REFUSAL_SHOWN_FLAG = 'refusalShown';

// True when the reporter was already told (or cancelled the operation choice
// themselves) — the screen should say nothing more.
export const reportAlreadyExplained = (err: any): boolean =>
  err?.status === 'CANCELLED' || err?.data?.[REFUSAL_SHOWN_FLAG] === true;

// Asks the reporter which of their active operations a report is for. A person
// on more than one active operation must pick one or cancel; the server
// verifies the choice. If nothing can ask them, the report is not sent.
export const askWhichOperation = (options: OperationOption[]): Promise<OperationChoice> =>
  new Promise((resolve) => {
    if (!listener) {
      resolve(null);
      return;
    }
    listener({ options, resolve });
  });
