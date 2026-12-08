import { readdirSync } from 'fs';
import { Collection } from 'discord.js';
import { Modal } from '~/lists/Objects';
import { srcDir } from '~/util/misc/runtime';

// Set the modals collection
const modals = new Collection<string, Modal>();

// Register all modals
const modalFiles = readdirSync(`${srcDir}/modals`).filter(file => file.endsWith('.ts'));
await Promise.all(modalFiles.map(async file => {
  const modalModule = await import(`../modals/${file}`);
  const name = Object.keys(modalModule)[0] as keyof typeof modalModule;
  const modal = { name, ...modalModule[name] };

  modals.set(modal.name, modal);
}));
logger.info(`${modalFiles.length} modals loaded`);

export default modals;