import { component$, useSignal, useStore } from '@qwik.dev/core';
import { routeAction$, routeLoader$, type DocumentHead } from '@qwik.dev/router';
import { ChannelType, type APIMessageTopLevelComponent } from 'discord-api-types/v10';
import Code from 'lucide-icons-qwik/icons/Code';
import DoorClosed from 'lucide-icons-qwik/icons/DoorClosed';
import DoorOpen from 'lucide-icons-qwik/icons/DoorOpen';
import Hash from 'lucide-icons-qwik/icons/Hash';
import Logs from 'lucide-icons-qwik/icons/Logs';
import MessagesSquare from 'lucide-icons-qwik/icons/MessagesSquare';
import Mic from 'lucide-icons-qwik/icons/Mic';
import Puzzle from 'lucide-icons-qwik/icons/Puzzle';
import Smile from 'lucide-icons-qwik/icons/Smile';
import Settings from 'lucide-icons-qwik/icons/Settings';
import Tags from 'lucide-icons-qwik/icons/Tags';
import Terminal from 'lucide-icons-qwik/icons/Terminal';
import Ticket from 'lucide-icons-qwik/icons/Ticket';
import User2 from 'lucide-icons-qwik/icons/User2';
import X from 'lucide-icons-qwik/icons/X';
import GuildAutomation from '~/components/GuildAutomation';
import GuildSettingsForm, { SettingsSelect, SettingsToggle } from '~/components/GuildSettingsForm';
import Menu, { MenuCategory, MobileMenu } from '~/components/Menu';
import MessageBuilder from '~/components/MessageBuilder';
import { DiscordBotError } from '~/utils/discordBot';
import { getGuild, handleDiscordLoadError } from '~/utils/discord';
import { tursoDb } from '~/utils/drizzle';
import { getGuildAccess } from '~/utils/guildAccess';
import { isSetupSection, loadGuildSetup, saveGuildSetup } from '~/utils/guildSetup';
import { auditGroups } from '~/utils/auditGroups';
import { InvalidSettings, loadGuildSettings, messageRevision, saveGuildSettings } from '~/utils/guildSettings';

const sections = [
  { id: 'general', label: 'General', icon: Settings },
  { id: 'voice-chats', label: 'Personal Voice Channels', icon: Mic },
  { id: 'tickets', label: 'Tickets', icon: Ticket },
  { id: 'audit-logs', label: 'Audit Logs', icon: Logs },
  { id: 'custom-commands', label: 'Custom Commands', icon: Terminal },
  { id: 'reaction-roles', label: 'Reaction Roles', icon: MessagesSquare },
  { id: 'auto-reactions', label: 'Automatic Reactions', icon: Smile },
];

const MenuLinks = component$(() => (
  <>
    {sections.map(({ id, label, icon: Icon }) => (
      <a key={id} class="lum-btn lum-bg-transparent rounded-lum-2" href={`#${id}`}>
        <Icon size={20} />
        {label}
      </a>
    ))}
  </>
));

export const useGuild = routeLoader$(async request => {
  const canManage = await getGuildAccess(request).catch(err => handleDiscordLoadError(request, err));
  if (!canManage) throw request.error(403, 'You need Administrator permission in this server.');
  const [metadata, db] = await Promise.all([
    getGuild(request).catch(err => handleDiscordLoadError(request, err)),
    tursoDb(request),
  ]);
  const [settings, setup] = await Promise.all([
    loadGuildSettings(db, metadata.guild.id),
    loadGuildSetup(db, metadata.guild.id),
  ]);
  const messages = settings?.LeaveJoinMessage;
  const [join, leave] = await Promise.all([messageRevision(messages?.join), messageRevision(messages?.leave)]);
  return { ...metadata, settings: settings ?? null, setup, messageRevisions: { join, leave } };
});

export const useSaveSettings = routeAction$(async (data, request) => {
  const section = typeof data.section === 'string' ? data.section : '';
  try {
    if (!await getGuildAccess(request)) return request.fail(403, { section, message: 'You need Administrator permission to change these settings.' });
    const [metadata, db] = await Promise.all([getGuild(request, true), tursoDb(request)]);
    if (isSetupSection(section)) {
      const result = await saveGuildSetup(request, db, metadata, data);
      return { section, ...result, failed: false };
    }
    const revision = await saveGuildSettings(db, metadata, data);
    return { section, message: 'Settings saved.', failed: false, revision };
  }
  catch (err) {
    if (err instanceof InvalidSettings) return request.fail(400, { section, message: err.message });
    if (err instanceof DiscordBotError) {
      if (err.status === 401 && err.userAuth) return request.fail(401, { section, message: 'Your Discord session expired. Sign in again.' });
      const message = err.status === 403 ? 'Sova is missing a Discord permission for this action.'
        : err.status === 404 ? 'Discord could not find the selected message, channel, or command.'
          : err.status === 429 ? 'Discord is rate limiting this action. Try again shortly.' : err.message;
      return request.fail(err.status < 500 ? err.status : 503, { section, message });
    }
    console.error('Failed to save guild settings', err);
    return request.fail(503, { section, message: 'Settings could not be saved. Try again.' });
  }
});

export default component$(() => {
  const { guild, channels, roles, settings, setup, messageRevisions } = useGuild().value;
  const action = useSaveSettings();
  const modalRef = useSignal<HTMLDialogElement>();
  const editingMessage = useSignal<'join' | 'leave'>('join');
  const draft = useStore<{ components: APIMessageTopLevelComponent[]; editor: number; revision: string }>({
    components: [], editor: 0, revision: '',
  });
  const selectedMessage = settings?.LeaveJoinMessage?.[editingMessage.value];
  const textChannels = channels
    .filter(item => item.type === ChannelType.GuildText || item.type === ChannelType.GuildAnnouncement)
    .map(item => ({ id: item.id, name: `#${item.name}` }));
  const categories = channels.filter(item => item.type === ChannelType.GuildCategory);
  const guildRoles = roles.filter(role => role.id !== guild.id);
  const ticket = settings?.Tickets;

  return (
    <section class="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-4 mx-auto max-w-7xl min-h-svh">
      <MobileMenu><MenuLinks /></MobileMenu>
      <Menu>
        <MenuCategory>
          <div q:slot="name" class="flex items-center gap-2 px-2 py-2 border-b border-gray-700">
            <Settings size={24} class="bg-linear-to-t from-purple-200/20 to-blue-200/20 p-1 rounded" />
            <span class="font-semibold text-lg">Server Settings</span>
          </div>
          <MenuLinks />
        </MenuCategory>
      </Menu>
      <div class="sm:col-span-2 lg:col-span-3 wrap-anywhere pt-35 sm:pt-25 pr-4 sm:pr-6 pl-2 sm:pl-3 flex flex-col gap-5">
        <div
          class="lum-card relative lum-bg-transparent"
        >
          <img class="absolute inset-0 -z-10 my-auto saturate-200 rounded-lum w-full h-full border-2 border-black object-cover"
            src={guild.icon ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}` : 'https://cdn.discordapp.com/embed/avatars/0.png'}
            alt={guild.name}
            width={400}
            height={400}
          />
          <div class="absolute inset-0 -z-10 backdrop-blur-lg lum-grad-bg-gray-950/80 rounded-lum"/>

          <div class="flex flex-row items-center gap-6">
            <div class="lum-bg-white/0 rounded-lum-4 shrink-0">
              <img src={guild.icon ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}` : 'https://cdn.discordapp.com/embed/avatars/0.png'}
                alt={guild.name} class="rounded-lum-4"
                width={64} height={64}/>
            </div>
            <h1 class="font-semibold tracking-tighter text-transparent bg-clip-text! bg-linear-to-t from-purple-200 to-blue-200 text-2xl/9 sm:text-4xl/14 md:text-5xl/18">
              {guild.name}
            </h1>
          </div>

          <div class="grid sm:grid-cols-2 gap-2">
            <div class="p-2">
              <p class="flex items-center gap-2 font-bold">
                <Code size={20} />
                ID
              </p>
              <p>
                {guild.id}
              </p>
            </div>
            <div class="p-2">
              <p class="flex items-center gap-2 font-bold">
                <Hash size={20} />
                Channels
              </p>
              <p>
                {channels.length}
              </p>
            </div>
            <div class="p-2">
              <p class="flex items-center gap-2 font-bold">
                <User2 size={20} />
                Online Members
              </p>
              <p>
                {guild.approximate_presence_count} / {guild.approximate_member_count}
              </p>
            </div>
            <div class="p-2">
              <p class="flex items-center gap-2 font-bold">
                <Tags size={20} />
                Roles
              </p>
              <p>
                {roles.length}
              </p>
            </div>
          </div>
        </div>

        <section id="general" class="scroll-mt-24 flex flex-col gap-4">
          <h2 class="font-semibold tracking-tighter text-xl sm:text-2xl">General</h2>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {(['join', 'leave'] as const).map(event => {
              const Icon = event === 'join' ? DoorOpen : DoorClosed;
              return (
                <div key={event} class="lum-card gap-3" id={`${event}-message`}>
                  <h3 class="flex items-center gap-2 font-semibold text-lg">
                    <Icon size={22} />
                    {event === 'join' ? 'Join Message' : 'Leave Message'}
                  </h3>
                  <button type="button" class="lum-btn rounded-lum-2 whitespace-normal" onClick$={() => {
                    const saved = settings?.LeaveJoinMessage?.[event];
                    const message = saved?.message || saved?.draft;
                    editingMessage.value = event;
                    // Reopening the same editor must also discard unsaved form controls.
                    draft.editor++;
                    draft.revision = messageRevisions[event];
                    draft.components = message ? JSON.parse(JSON.stringify(message.components)) : [];
                    modalRef.value?.showModal();
                  }}>
                    <Puzzle size={20} />
                    Open Message Builder
                  </button>
                </div>
              );
            })}
          </div>
          <div class="lum-card gap-4">
            <h3 class="font-semibold text-lg">Suggestions</h3>
            <GuildSettingsForm action={action} section="suggestions">
              <SettingsSelect label="Suggestion channel" name="channel" options={textChannels} current={settings?.Suggestions?.channelId} empty="Channel where the command is used" />
              <SettingsToggle label="Create a discussion thread for each suggestion" name="threads" checked={settings?.Suggestions?.threads !== false} />
            </GuildSettingsForm>
          </div>
          <div class="lum-card gap-4">
            <h3 class="font-semibold text-lg">Moderation and Messages</h3>
            <GuildSettingsForm action={action} section="general">
              <SettingsSelect label="Moderation and suggestion decision log channel" name="channel" options={textChannels} current={settings?.LogChannelId} empty="Disabled" />
              <label class="flex flex-col gap-1">
                <span>Shorten messages at this many lines</span>
                <input class="lum-input rounded-lum-2" type="number" name="lines" min="0" max="2000" required value={settings?.ShortenAfterLines ?? 0} />
                <span class="text-sm text-lum-text-secondary">Use 0 to disable shortening.</span>
              </label>
            </GuildSettingsForm>
          </div>
        </section>

        <section id="voice-chats" class="lum-card gap-4 scroll-mt-24">
          <h2 class="flex items-center gap-2 font-semibold tracking-tighter text-xl sm:text-2xl"><Mic size={24} /> Personal Voice Channels</h2>
          <GuildSettingsForm action={action} section="voicechats">
            <SettingsSelect label="Category" name="category" options={categories} current={settings?.VoiceChats?.categoryId} empty="No category" />
            <SettingsToggle label="Make new personal voice channels public" name="public" checked={settings?.VoiceChats?.public} />
          </GuildSettingsForm>
        </section>

        <section id="tickets" class="lum-card gap-4 scroll-mt-24">
          <h2 class="flex items-center gap-2 font-semibold tracking-tighter text-xl sm:text-2xl"><Ticket size={24} /> Tickets</h2>
          <GuildSettingsForm action={action} section="tickets">
            <input type="hidden" name="ticketRevision" value={JSON.stringify(ticket ?? null)} />
            <SettingsToggle label="Allow members to open tickets" name="enabled" checked={ticket?.enabled !== false} />
            <div class="grid sm:grid-cols-2 gap-4">
              <SettingsSelect label="Ticket panel controls" name="mode" current={ticket?.mode ?? 'buttons'} options={[{ id: 'buttons', name: 'Buttons' }, { id: 'reactions', name: 'Reactions' }]} />
              <SettingsSelect label="Category" name="category" current={ticket?.categoryId} options={categories} empty="No category" />
              <SettingsSelect label="Staff access role" name="staff" current={ticket?.roleId} options={guildRoles} empty="Administrators only" />
              <SettingsSelect label="Ticket closure log" name="transcripts" current={ticket?.logChannelId} options={textChannels} empty="No staff log channel" />
              <SettingsSelect label="Mention when a ticket opens" name="ping" current={ticket?.mention} options={[{ id: 'here', name: '@here' }, { id: 'everyone', name: '@everyone' }, ...guildRoles]} empty="No mention" />
            </div>
            <div class="flex flex-col gap-1">
              <SettingsToggle label="Upload ticket transcripts when tickets close" name="transcriptUploads"
                checked={ticket?.transcriptUploads === undefined || ticket.transcriptUploads === true} />
              <p class="text-sm text-lum-text-secondary">
                Sova sends ticket messages and attachment links to transcript.luminescent.dev and shares a link with participants and staff.
                This also applies to open tickets, even without a staff log channel. Turning it off keeps closure notices and leaves previous uploads unchanged.
              </p>
            </div>
            <SettingsToggle label="Number ticket channels instead of using usernames" name="numbered" checked={ticket?.numbered !== false} />
            <SettingsToggle label="Close tickets at the daily check after 24 hours without messages, unless someone is in the ticket voice channel" name="autoClose" checked={ticket?.autoClose} />
          </GuildSettingsForm>
          <div class="border-t border-gray-700 pt-4 flex flex-col gap-3">
            <h3 class="font-semibold text-lg">Publish a Ticket Panel</h3>
            <GuildSettingsForm action={action} section="ticket-panel" submitLabel="Post panel">
              <SettingsSelect label="Post to channel" name="channel" options={textChannels} empty="Choose a channel" required />
            </GuildSettingsForm>
          </div>
        </section>

        <section id="audit-logs" class="lum-card gap-4 scroll-mt-24">
          <h2 class="flex items-center gap-2 font-semibold tracking-tighter text-xl sm:text-2xl"><Logs size={24} /> Audit Logs</h2>
          <GuildSettingsForm action={action} section="audit">
            <SettingsSelect label="Default destination for all events" name="all" options={textChannels} current={settings?.AuditLogs?.all} empty="Disabled" />
            {auditGroups.map(group => (
              <details key={group.label} class="border border-gray-700 rounded-lum-2 px-3 py-2">
                <summary class="cursor-pointer font-medium">{group.label}</summary>
                <div class="grid sm:grid-cols-2 gap-4 my-3">
                  {group.items.map(([id, label]) => (
                    <SettingsSelect key={id} label={label} name={id} options={textChannels} current={settings?.AuditLogs?.[id]} empty="Use default destination" />
                  ))}
                </div>
              </details>
            ))}
          </GuildSettingsForm>
        </section>
        <GuildAutomation setup={setup} autoReactions={settings?.Reactions ?? null} action={action}
          channels={textChannels} roles={guildRoles.filter(role => !role.managed)} />
      </div>

      <dialog ref={modalRef} aria-labelledby="message-builder-title" class="m-auto hidden open:flex flex-col w-full max-w-[min(95vw,70rem)] max-h-[90vh] overflow-auto text-lum-text lum-card p-3 sm:p-7 lum-bg-gray-950/95 backdrop-blur-xl">
        <div class="flex items-center gap-3">
          <Puzzle size={28} />
          <h2 id="message-builder-title" class="font-semibold tracking-tighter text-xl sm:text-2xl">{editingMessage.value === 'join' ? 'Join' : 'Leave'} Message</h2>
          <button type="button" aria-label="Close message builder" class="lum-btn lum-bg-transparent ml-auto" onClick$={() => modalRef.value?.close()}><X size={20} /></button>
        </div>
        <MessageBuilder key={draft.editor} components={draft.components} />
        <GuildSettingsForm key={draft.editor} action={action} section={editingMessage.value}
          onSubmitCompleted$={({ detail }) => {
            // A failed save also refreshes the loader. Never pair that newer revision with this older draft.
            if (detail.value?.section === editingMessage.value && detail.value.revision) draft.revision = detail.value.revision;
          }}>
          <input type="hidden" name="messageRevision" value={draft.revision} />
          <input type="hidden" name="components" value={JSON.stringify(draft.components)} />
          <SettingsSelect label="Destination" name="channel" options={textChannels} current={selectedMessage?.channelId} empty="Discord system channel" />
          <SettingsToggle label="Send this message" name="enabled" checked={!!selectedMessage?.message} />
          <p class="text-sm text-lum-text-secondary">Saving with sending off keeps a draft. Remove all components and save with sending off to clear it.</p>
          <p class="text-sm text-lum-text-secondary">Use {'{USER MENTION}'} or {'{USER TAG}'} to include the member in the message.</p>
        </GuildSettingsForm>
      </dialog>
    </section>
  );
});

export const head: DocumentHead = {
  title: 'Dashboard',
  meta: [
    {
      name: 'description',
      content: 'The Sova Dashboard',
    },
    {
      property: 'og:description',
      content: 'The Sova Dashboard',
    },
  ],
};