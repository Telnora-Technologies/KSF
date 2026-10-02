import { TransportTeamGroup } from '../types';

// Mirrors frontend/src/utils/transportDispatcher.ts - "Message Dispatcher"
// buttons on the Transport Lead dashboard all want the same thing: the id
// of the operation's actual dispatcher, to deep-link into a chat with them.
export const getDispatcherId = (team: TransportTeamGroup[], operationId?: number): number | undefined => {
  if (!operationId) return undefined;
  const group = team.find((g) => g.operation_id === operationId);
  return group?.dispatchers[0]?.id;
};
