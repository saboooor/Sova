import { component$, Slot, type QRL } from '@qwik.dev/core';
import { Form, type FormSubmitSuccessDetail } from '@qwik.dev/router';
import type { useSaveSettings } from '~/routes/dashboard/[guildId]';

type SaveResult = NonNullable<ReturnType<typeof useSaveSettings>['value']>;
type Option = { id: string; name: string };

export const SettingsSelect = component$(({ label, name, options, current, empty, required }: {
  label: string;
  name: string;
  options: Option[];
  current?: string | null;
  empty?: string;
  required?: boolean;
}) => (
  <label class="flex min-w-0 flex-col gap-1">
    <span>{label}</span>
    <select name={name} required={required} class="lum-input min-w-0 w-full rounded-lum-2" value={current ?? ''}>
      {empty !== undefined && <option value="" selected={!current}>{empty}</option>}
      {current && !options.some(option => option.id === current) && (
        <option value="" selected>Previously selected item is unavailable</option>
      )}
      {options.map(option => <option key={option.id} value={option.id} selected={current === option.id}>{option.name}</option>)}
    </select>
  </label>
));

export const SettingsToggle = component$(({ label, name, checked }: {
  label: string;
  name: string;
  checked?: boolean;
}) => (
  <label class="flex gap-2 items-center">
    <input class="size-4 shrink-0 accent-indigo-400" type="checkbox" name={name} checked={checked} />
    <span>{label}</span>
  </label>
));

export default component$(({ action, section, submitLabel = 'Save settings', onSubmitCompleted$ }: {
  action: ReturnType<typeof useSaveSettings>;
  section: string;
  submitLabel?: string;
  onSubmitCompleted$?: QRL<(event: CustomEvent<FormSubmitSuccessDetail<SaveResult>>) => void>;
}) => (
  <Form action={action} onSubmitCompleted$={onSubmitCompleted$} class="flex flex-col gap-4">
    <input type="hidden" name="section" value={section} />
    <Slot />
    <div class="flex flex-wrap items-center gap-3">
      <button type="submit" class="lum-btn rounded-lum-2" disabled={action.isRunning}>
        {action.isRunning && action.formData?.get('section') === section ? 'Working…' : submitLabel}
      </button>
      {action.value?.section === section && (
        <p aria-live="polite" class={action.value.failed ? 'text-red-300' : 'text-green-300'}>
          {action.value.message}
          {action.value.url && <> <a href={action.value.url} target="_blank" rel="noopener noreferrer" class="underline">View in Discord</a></>}
        </p>
      )}
    </div>
  </Form>
));
