export const auditGroups = [
  { label: 'Channels', items: [['channel', 'All channel events'], ['channelcreate', 'Created'], ['channeldelete', 'Deleted'], ['channelupdate', 'Updated']] },
  { label: 'Members', items: [['member', 'All member events'], ['memberjoin', 'Joined'], ['memberleave', 'Left'], ['membernameupdate', 'Name changed'], ['memberrolesupdate', 'Roles changed']] },
  { label: 'Messages', items: [['message', 'All message events'], ['messagedelete', 'Deleted'], ['messagedeletebulk', 'Bulk deleted'], ['messageupdate', 'Edited']] },
  { label: 'Roles', items: [['role', 'All role events'], ['rolecreate', 'Created'], ['roledelete', 'Deleted'], ['roleupdate', 'Updated']] },
  { label: 'Voice', items: [['voice', 'All voice events'], ['voicejoin', 'Joined'], ['voiceleave', 'Left'], ['voicemove', 'Moved'], ['voicemute', 'Muted'], ['voicedeafen', 'Deafened']] },
] as const;
