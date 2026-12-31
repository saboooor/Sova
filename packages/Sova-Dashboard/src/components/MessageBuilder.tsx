import { component$ } from '@qwik.dev/core';
import { ComponentType, type APIMediaGalleryItem, type APIMessageTopLevelComponent, type APITextDisplayComponent } from 'discord-api-types/payloads/v10';
import Check from 'lucide-icons-qwik/icons/Check';
import Image from 'lucide-icons-qwik/icons/Image';
import Plus from 'lucide-icons-qwik/icons/Plus';
import Square from 'lucide-icons-qwik/icons/Square';
import Trash from 'lucide-icons-qwik/icons/Trash';
import Sova from './images/Sova';

export default component$(({ components }: { components: APIMessageTopLevelComponent[] }) => (
  <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
    <MessageBuilder components={components} />
    <MessagePreview components={components} />
  </div>
));

const TextField = component$(({ text }: { text: APITextDisplayComponent }) => (
  <label class="flex min-w-0 flex-col gap-1">
    <span class="text-sm">Text</span>
    <textarea class="lum-input rounded-lum-3 whitespace-pre-wrap min-h-20" value={text.content} maxLength={4000}
      onInput$={(_, el) => { text.content = el.value; }} />
  </label>
));

const ImageFields = component$(({ image }: { image: APIMediaGalleryItem }) => (
  <div class="grid grid-cols-1 gap-1">
    <label class="flex flex-col gap-1">
      <span class="text-sm">Image URL</span>
      <input class="lum-input rounded-lum-3" type="url" value={image.media.url} placeholder="https://…"
        onInput$={(_, el) => { image.media.url = el.value.trim(); }} />
    </label>
    <label class="flex flex-col gap-1">
      <span class="text-sm">Image description</span>
      <input class="lum-input rounded-lum-3" value={image.description ?? ''}
        onInput$={(_, el) => { image.description = el.value || undefined; }} />
    </label>
  </div>
));

export const MessageBuilder = component$(({ components, isInContainer = false }: {
  components: APIMessageTopLevelComponent[];
  isInContainer?: boolean;
}) => {
  const full = components.length >= (isInContainer ? 10 : 40);
  return <div class={{
    'flex min-w-0 flex-col gap-2': true,
    'lum-card p-2': !isInContainer,
  }}>
    <div class="flex flex-wrap items-center gap-2">
      <button type="button" class="lum-btn" disabled={full} onClick$={() => {
        components.push({ type: ComponentType.TextDisplay, content: 'Hello, World!' });
      }}>
        <Plus size={18} />
        Add Text
      </button>
      <button type="button" class="lum-btn" disabled={full} onClick$={() => {
        components.push({ type: ComponentType.Separator });
      }}>
        <Plus size={18} />
        Add Separator
      </button>
      <button type="button" class="lum-btn" disabled={full} onClick$={() => {
        components.push({ type: ComponentType.MediaGallery, items: [{ media: { url: '' } }] });
      }}>
        <Image size={18} />
        Add Gallery
      </button>
      {!isInContainer &&
        <button type="button" class="lum-btn" disabled={full} onClick$={() => {
          components.push({ type: ComponentType.Container, components: [] });
        }}>
          <Square size={18} />
          Add Container
        </button>
      }
    </div>
    {components.map((component, index) => <div key={index} class="lum-card lum-bg-gray-800/50 rounded-lum-2 p-2 gap-2">
      {component.type === ComponentType.Container &&
        <MessageBuilder components={component.components} isInContainer />
      }
      {component.type === ComponentType.TextDisplay && <>
        <TextField text={component} />
        <button type="button" class="lum-btn rounded-lum-3 lum-bg-transparent self-start" onClick$={() => {
          components[index] = {
            type: ComponentType.Section,
            components: [component],
            accessory: { type: ComponentType.Thumbnail, media: { url: '' } },
          };
        }}>
          <Image size={18} />
          Add Thumbnail
        </button>
      </>}

      {component.type === ComponentType.Section && component.accessory.type === ComponentType.Thumbnail && <>
        {component.components.map((text, i) => <TextField key={i} text={text} />)}
        <ImageFields image={component.accessory} />
        <button type="button" class="lum-btn rounded-lum-3 lum-bg-transparent whitespace-normal self-start"
          disabled={components.length + component.components.length - 1 > (isInContainer ? 10 : 40)}
          onClick$={() => {
            components.splice(index, 1, ...component.components);
          }}>
          Remove Thumbnail
        </button>
      </>}

      {component.type === ComponentType.Separator && <hr class="my-2 border-gray-600" />}

      {component.type === ComponentType.MediaGallery && <>
        {component.items.map((item, itemIndex) => <div key={itemIndex} class="flex flex-col gap-1">
          <ImageFields image={item} />
          {component.items.length > 1 &&
            <button type="button" class="lum-btn rounded-lum-3 lum-bg-transparent self-start" onClick$={() => {
              component.items.splice(itemIndex, 1);
            }}>
              Remove Image {itemIndex + 1}
            </button>
          }
        </div>)}
        <button type="button" class="lum-btn rounded-lum-3 lum-bg-transparent self-start" disabled={component.items.length >= 10}
          onClick$={() => {
            component.items.push({ media: { url: '' } });
          }}>
          <Image size={18} />
          Add Image
        </button>
      </>}

      <button type="button" class="lum-btn self-end p-2 rounded-lum-3 lum-bg-transparent hover:lum-bg-red-500"
        aria-label={`Remove ${isInContainer ? 'nested ' : ''}component ${index + 1}`} onClick$={() => {
          components.splice(index, 1);
        }}>
        <Trash size={20} />
      </button>
    </div>)}
  </div>;
});

export const MessagePreview = component$(({ components }: {
  components: APIMessageTopLevelComponent[];
}) => {
  return <div class="flex min-w-0 lum-bg-discord-600 rounded-lum p-3">
    <Sova width={40} height={40} class="w-10 h-10 mr-2 shrink-0 rounded-full" alt="Sova" />
    <div class="min-w-0 flex-1 wrap-anywhere whitespace-pre-wrap">
      <div class="flex flex-wrap items-center gap-2">
        <p class="font-bold">Sova</p>
        <p class="flex items-center text-sm bg-indigo-500 font-bold px-1.5 rounded-md">
          <Check size={16} strokeWidth={4} /> APP
        </p>
        <p class="text-sm text-gray-400">Today at 12:00 PM</p>
      </div>
      <ComponentsPreview components={components} />
    </div>
  </div>;
});

const ImagePreview = component$(({ image }: { image: APIMediaGalleryItem }) => (
  /^https?:\/\//i.test(image.media.url)
    ? <img src={image.media.url} alt={image.description ?? ''} width={256} height={256} referrerPolicy="no-referrer" class="w-full h-auto max-h-64 object-contain rounded" />
    : <span class="text-sm">Enter an image URL</span>
));

export const ComponentsPreview = component$(({ components }: {
  components: APIMessageTopLevelComponent[];
}) => (
  <>
    {components.map((component, index) => <div key={index}>
      {component.type === ComponentType.Container &&
        <div class="flex flex-col rounded-xl bg-discord-500 border border-discord-300 p-3">
          <ComponentsPreview components={component.components} />
        </div>
      }
      {component.type === ComponentType.TextDisplay && <p>{component.content}</p>}
      {component.type === ComponentType.Section && component.accessory.type === ComponentType.Thumbnail &&
        <div class="flex flex-wrap items-start gap-2">
          <div class="min-w-0 flex-1 basis-24">
            {component.components.map((text, i) => <p key={i}>{text.content}</p>)}
          </div>
          <div class="w-24 max-w-full"><ImagePreview image={component.accessory} /></div>
        </div>
      }
      {component.type === ComponentType.Separator && <hr class="my-4 border-gray-600" />}
      {component.type === ComponentType.MediaGallery &&
        <div class="grid grid-cols-2 items-start gap-2">
          {component.items.map((item, i) => <ImagePreview key={i} image={item} />)}
        </div>
      }
    </div>)}
  </>
));
