export function replyJSON(content: string, isPublic: boolean) {
  return JSON.stringify([{ type: 1, content, ephemeral: !isPublic }], null, 2);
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
