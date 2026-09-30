import { TransportTeamGroup } from '../types';

// "Message Dispatcher" buttons across Transport screens all want the same
// thing: the id of the operation's actual dispatcher, to deep-link straight
// into a chat with them (chat?startUserId=...) instead of the bare chat
// list. One operation can only have this queried per its own id, so this is
// just the shared lookup every one of those buttons needs.
export const getDispatcherId = (team: TransportTeamGroup[], operationId?: number): number | undefined => {
  if (!operationId) return undefined;
  const group = team.find((g) => g.operation_id === operationId);
  return group?.dispatchers[0]?.id as number | undefined;
};
