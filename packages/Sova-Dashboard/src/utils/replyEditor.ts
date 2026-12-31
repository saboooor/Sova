export const actionJSONLimit = 6000;

// A compact action list that fit when saved must still fit when reopened.
export function formatActions(actions: unknown[]) {
  const pretty = JSON.stringify(actions, null, 2);
  return pretty.length <= actionJSONLimit ? pretty : JSON.stringify(actions);
}

export function replyJSON(content: string, isPublic: boolean) {
  return formatActions([{ type: 1, content, ephemeral: !isPublic }]);
}

// Only offer the simple editor when switching back will preserve every action and field.
export function readReply(json: string) {
  if (!json.trim()) return { content: '', isPublic: false };
  let actions: unknown;
  try { actions = JSON.parse(json); }
  catch { return; }
  if (!Array.isArray(actions) || actions.length !== 1) return;
  const [action] = actions;
  if (action?.type !== 1 || typeof action.content !== 'string'
    || (action.ephemeral !== undefined && typeof action.ephemeral !== 'boolean')
    || Object.keys(action).some(key => !['type', 'content', 'ephemeral'].includes(key))) return;

  // Discord treats a missing ephemeral flag on an existing reply as public.
  return { content: action.content as string, isPublic: !action.ephemeral };
}
