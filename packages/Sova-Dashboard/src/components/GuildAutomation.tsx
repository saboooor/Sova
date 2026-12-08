import { component$, Slot, useSignal } from '@qwik.dev/core';
import { Form } from '@qwik.dev/router';
import MessagesSquare from 'lucide-icons-qwik/icons/MessagesSquare';
import Smile from 'lucide-icons-qwik/icons/Smile';
import Terminal from 'lucide-icons-qwik/icons/Terminal';
import type { useSaveSettings } from '~/routes/dashboard/[guildId]';
import type { loadGuildSetup } from '~/utils/guildSetup';
import type { loadGuildSettings } from '~/utils/guildSettings';
import GuildSettingsForm, { SettingsSelect, SettingsToggle } from './GuildSettingsForm';

type Setup = Awaited<ReturnType<typeof loadGuildSetup>>;
type Rules = NonNullable<Awaited<ReturnType<typeof loadGuildSettings>>>['Reactions'];
type Action = ReturnType<typeof useSaveSettings>;
type Option = { id: string; name: string };

const RemoveRule = component$(({ action, section, label }: { action: Action; section: string; label: string }) => (
  <Form action={action}>
    <input type="hidden" name="section" value={section} />
    <input type="hidden" name="operation" value="remove" />
    <Slot />
    <button class="lum-btn lum-bg-transparent rounded-lum-2 text-red-300" type="submit" aria-label={label} disabled={action.isRunning}>Remove</button>
  </Form>
));

export default component$(({ setup, autoReactions, action, channels, roles }: {
  setup: Setup;
  autoReactions: Rules;
  action: Action;
  channels: Option[];
  roles: Option[];
}) => {
  const editingCommand = useSignal<string>();
  const editingReaction = useSignal<string>();
  const editingAuto = useSignal<string>();
  const command = setup.customCommands.find(entry => entry.name === editingCommand.value);
  const reaction = setup.reactionRoles.find(entry => `${entry.messageId}:${entry.emoji}` === editingReaction.value);
  const automatic = autoReactions?.find(entry => entry.pattern === editingAuto.value);

  return (
    <>
      <section id="custom-commands" class="lum-card gap-4 scroll-mt-24">
        <h2 class="flex items-center gap-2 font-semibold tracking-tighter text-xl sm:text-2xl"><Terminal size={24} /> Custom Commands</h2>
        {setup.customCommands.length > 0 && (
          <ul class="divide-y divide-gray-700">
            {setup.customCommands.map(entry => (
              <li key={entry.name} class="flex flex-wrap justify-between gap-2 py-2">
                <div class="min-w-0">
                  <p class="font-medium">/{entry.name}</p>
                  <p class="text-sm text-lum-text-secondary break-words">{entry.description}</p>
                </div>
                <div class="flex gap-2">
                  <button type="button" class="lum-btn lum-bg-transparent rounded-lum-2" onClick$={() => { editingCommand.value = entry.name; }}>Edit</button>
                  <RemoveRule action={action} section="custom-commands" label={`Remove /${entry.name}`}>
                    <input type="hidden" name="name" value={entry.name} />
                  </RemoveRule>
                </div>
              </li>
            ))}
          </ul>
        )}
        <GuildSettingsForm key={command?.name ?? 'new-command'} action={action} section="custom-commands" submitLabel={command ? 'Save command' : 'Create command'}>
          <div class="grid sm:grid-cols-2 gap-4">
            <label class="flex flex-col gap-1">
              <span>Command name</span>
              <input name="name" class="lum-input rounded-lum-2" required maxLength={32} pattern="[a-zA-Z0-9_\-]+" readOnly={!!command} value={command?.name ?? ''} />
            </label>
            <label class="flex flex-col gap-1">
              <span>Description</span>
              <input name="description" class="lum-input rounded-lum-2" required maxLength={100} value={command?.description ?? ''} />
            </label>
          </div>
          <label class="flex flex-col gap-1">
            <span>Actions (JSON)</span>
            <textarea name="actions" class="lum-input rounded-lum-2 font-mono text-sm min-h-32" required maxLength={6000} spellcheck={false}
              placeholder='[{"type":1,"content":"Hello!","ephemeral":true}]'
              value={command ? JSON.stringify(command.actions, null, 2) : ''} />
          </label>
          <details class="text-sm text-lum-text-secondary">
            <summary class="cursor-pointer font-medium">Supported actions</summary>
            <ul class="list-disc pl-5 space-y-1 mt-2">
              <li><code>1</code> sends a message using <code>content</code> or <code>embeds</code>, with optional <code>channelId</code> or <code>ephemeral</code>.</li>
              <li><code>2</code> waits for <code>ms</code> milliseconds.</li>
              <li><code>3</code> edits a <code>channelId</code> and can set its <code>name</code>, <code>topic</code>, or <code>parentId</code>.</li>
              <li><code>4</code> manages a <code>roleId</code> with <code>add</code>, <code>remove</code>, <code>toggle</code>, <code>name</code>, <code>color</code>, or <code>hoist</code>.</li>
            </ul>
          </details>
          {command && <button type="button" class="lum-btn lum-bg-transparent rounded-lum-2 self-start" onClick$={() => { editingCommand.value = undefined; }}>New command</button>}
        </GuildSettingsForm>
      </section>

      <section id="reaction-roles" class="lum-card gap-4 scroll-mt-24">
        <h2 class="flex items-center gap-2 font-semibold tracking-tighter text-xl sm:text-2xl"><MessagesSquare size={24} /> Reaction Roles</h2>
        {setup.reactionRoles.length > 0 && (
          <ul class="divide-y divide-gray-700">
            {setup.reactionRoles.map(entry => {
              const id = `${entry.messageId}:${entry.emoji}`;
              return (
                <li key={id} class="flex flex-wrap justify-between gap-2 py-2">
                  <div>
                    <p class="font-medium break-words">{entry.emoji} → {roles.find(role => role.id === entry.roleId)?.name ?? 'Unavailable role'}</p>
                    <a class="text-sm underline text-lum-text-secondary" href={`https://discord.com/channels/${entry.guildId}/${entry.channelId}/${entry.messageId}`} target="_blank" rel="noopener noreferrer">
                      {channels.find(channel => channel.id === entry.channelId)?.name ?? 'Open message'}
                    </a>
                  </div>
                  <div class="flex gap-2">
                    <button type="button" class="lum-btn lum-bg-transparent rounded-lum-2" onClick$={() => { editingReaction.value = id; }}>Edit</button>
                    <RemoveRule action={action} section="reaction-roles" label={`Remove reaction role for ${entry.emoji}`}>
                      <input type="hidden" name="channel" value={entry.channelId} />
                      <input type="hidden" name="message" value={entry.messageId} />
                      <input type="hidden" name="emoji" value={entry.emoji} />
                    </RemoveRule>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <GuildSettingsForm key={editingReaction.value ?? 'new-reaction'} action={action} section="reaction-roles" submitLabel={reaction ? 'Save reaction role' : 'Add reaction role'}>
          {reaction && <input type="hidden" name="channel" value={reaction.channelId} />}
          <div class="grid sm:grid-cols-2 gap-4">
            {reaction ? (
              <p>Channel <strong>{channels.find(channel => channel.id === reaction.channelId)?.name ?? 'Unavailable'}</strong></p>
            ) : (
              <SettingsSelect label="Message channel" name="channel" options={channels} empty="Choose a channel" required />
            )}
            <label class="flex flex-col gap-1">
              <span>Message ID</span>
              <input name="message" class="lum-input rounded-lum-2" required pattern="[0-9]{17,20}" inputMode="numeric" readOnly={!!reaction} value={reaction?.messageId ?? ''} />
            </label>
            <label class="flex flex-col gap-1">
              <span>Emoji</span>
              <input name="emoji" class="lum-input rounded-lum-2" required maxLength={100} readOnly={!!reaction} value={reaction?.emoji ?? ''} placeholder="🎫 or <:name:emoji_id>" />
            </label>
            <SettingsSelect label="Role to assign" name="role" options={roles} current={reaction?.roleId} empty="Choose a role" required />
          </div>
          <SettingsToggle label="Toggle the role on each reaction" name="toggle" checked={reaction?.toggle ?? true} />
          <SettingsToggle label="Hide public role change confirmations" name="silent" checked={reaction?.silent} />
          {reaction && <button type="button" class="lum-btn lum-bg-transparent rounded-lum-2 self-start" onClick$={() => { editingReaction.value = undefined; }}>New reaction role</button>}
        </GuildSettingsForm>
      </section>

      <section id="auto-reactions" class="lum-card gap-4 scroll-mt-24">
        <h2 class="flex items-center gap-2 font-semibold tracking-tighter text-xl sm:text-2xl"><Smile size={24} /> Automatic Reactions</h2>
        {!!autoReactions?.length && (
          <ul class="divide-y divide-gray-700">
            {autoReactions.map(rule => (
              <li key={rule.pattern} class="flex flex-wrap justify-between gap-2 py-2">
                <div class="min-w-0">
                  <code class="break-all">{rule.pattern}</code>
                  <p class="text-sm text-lum-text-secondary break-words">{rule.emojis.join(' ')}</p>
                </div>
                <div class="flex gap-2">
                  <button type="button" class="lum-btn lum-bg-transparent rounded-lum-2" onClick$={() => { editingAuto.value = rule.pattern; }}>Edit</button>
                  <RemoveRule action={action} section="auto-reactions" label={`Remove automatic reaction for ${rule.pattern}`}>
                    <input type="hidden" name="pattern" value={rule.pattern} />
                  </RemoveRule>
                </div>
              </li>
            ))}
          </ul>
        )}
        <GuildSettingsForm key={automatic?.pattern ?? 'new-auto-reaction'} action={action} section="auto-reactions" submitLabel={automatic ? 'Save rule' : 'Add rule'}>
          {automatic && <input type="hidden" name="previousPattern" value={automatic.pattern} />}
          <div class="grid sm:grid-cols-2 gap-4">
            <label class="flex flex-col gap-1">
              <span>Regular expression</span>
              <input name="pattern" class="lum-input rounded-lum-2 font-mono" required maxLength={150} value={automatic?.pattern ?? ''} />
            </label>
            <label class="flex flex-col gap-1">
              <span>Emojis, separated by spaces</span>
              <input name="emojis" class="lum-input rounded-lum-2" required maxLength={150} value={automatic?.emojis.join(' ') ?? ''} />
            </label>
          </div>
          <SettingsToggle label="Match upper and lower case separately" name="caseSensitive" checked={automatic ? !automatic.flags?.includes('i') : false} />
          {automatic && <button type="button" class="lum-btn lum-bg-transparent rounded-lum-2 self-start" onClick$={() => { editingAuto.value = undefined; }}>New rule</button>}
        </GuildSettingsForm>
      </section>
    </>
  );
});
