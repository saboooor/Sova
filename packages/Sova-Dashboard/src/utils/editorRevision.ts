// Keep the form small even when the saved editor contains a long template.
export async function editorRevision(data: unknown) {
  const input = new TextEncoder().encode(JSON.stringify(data));
  const digest = await crypto.subtle.digest('SHA-256', input);
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}
