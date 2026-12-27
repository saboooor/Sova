import { ComponentType, type Message, type TopLevelComponent } from 'discord.js';
import parseMentions from './parseMentions';

function displayText(component: TopLevelComponent): string[] {
  switch (component.type) {
  case ComponentType.TextDisplay:
    return [component.content];
  case ComponentType.Container:
    if (component.spoiler) return ['[Spoiler]'];
    return component.components.flatMap(displayText);
  case ComponentType.Section:
    return component.components.flatMap(displayText);
  default:
    // Skip buttons, menus, custom IDs and other non-text controls.
    return [];
  }
}

export default function panelContent(message: Message<true>, format = parseMentions) {
  const text = message.components.flatMap(displayText).join('\n');
  return text ? format(text, message.guild) : undefined;
}
