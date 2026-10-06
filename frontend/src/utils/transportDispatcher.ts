import { TransportTeamGroup } from '../types';

// "Message Dispatcher" buttons across Transport screens all want the same
// thing: the id of the program's actual dispatcher, to deep-link straight
// into a chat with them (chat?startUserId=...) instead of the bare chat
// list. The team is grouped per transport program (with older operation-only
// groups for roster-only teams), so look the program up first and fall back to
// its linked operation.
export const getDispatcherId = (
  team: TransportTeamGroup[],
  program?: { id?: number; operation_id?: number | null },
): number | undefined => {
  if (!program) return undefined;
  const group =
    team.find((g) => g.program_id && g.program_id === program.id) ||
    (program.operation_id ? team.find((g) => !g.program_id && g.operation_id === program.operation_id) : undefined);
  return group?.dispatchers[0]?.id as number | undefined;
};
