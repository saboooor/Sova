import { component$, useSignal } from '@qwik.dev/core';
import { actionJSONLimit, readReply, replyJSON } from '~/utils/replyEditor';

export default component$(({ initial }: { initial: string }) => {
  const saved = readReply(initial);
  const advanced = useSignal(!saved);
  const content = useSignal(saved?.content ?? '');
  const isPublic = useSignal(saved?.isPublic ?? false);
  const json = useSignal(initial);

  if (!advanced.value) return <>
    <label class="flex flex-col gap-1">
      <span>Reply</span>
      <textarea name="reply" class="lum-input rounded-lum-2 whitespace-pre-wrap min-h-24" required maxLength={2000}
        placeholder="Welcome to the server!" bind:value={content} />
    </label>
    <label class="flex gap-2 items-center">
      <input type="checkbox" name="publicReply" class="size-4 shrink-0 accent-indigo-400" bind:checked={isPublic} />
      Show the reply to everyone in the channel
    </label>
    <button type="button" class="lum-btn lum-bg-transparent rounded-lum-2 self-start" onClick$={() => {
      json.value = replyJSON(content.value, isPublic.value);
      advanced.value = true;
    }}>Edit actions as JSON</button>
  </>;

  const reply = readReply(json.value);
  return <>
    <label class="flex flex-col gap-1">
      <span>Actions (JSON)</span>
      <textarea name="actions" class="lum-input rounded-lum-2 whitespace-pre-wrap font-mono text-sm min-h-32" required maxLength={actionJSONLimit} spellcheck={false}
        placeholder='[{"type":1,"content":"Hello!","ephemeral":true}]' bind:value={json} />
    </label>
    {reply && (
      <button type="button" class="lum-btn lum-bg-transparent rounded-lum-2 self-start" onClick$={() => {
        content.value = reply.content;
        isPublic.value = reply.isPublic;
        advanced.value = false;
      }}>Edit as a simple reply</button>
    )}
    <details class="text-sm text-lum-text-secondary">
      <summary class="cursor-pointer font-medium">Supported actions</summary>
      <ul class="list-disc pl-5 space-y-1 mt-2">
        <li><code>1</code> sends <code>content</code> or <code>embeds</code>. For a private reply, set <code>ephemeral</code> to <code>true</code> and omit <code>channelId</code>. Channel posts are public.</li>
        <li><code>2</code> waits for <code>ms</code> milliseconds.</li>
        <li><code>3</code> edits a <code>channelId</code> and can set its <code>name</code>, <code>topic</code>, or <code>parentId</code>.</li>
        <li><code>4</code> manages a <code>roleId</code> with <code>add</code>, <code>remove</code>, <code>toggle</code>, <code>name</code>, <code>color</code>, or <code>hoist</code>.</li>
      </ul>
    </details>
  </>;
});
