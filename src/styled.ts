// Resolves once the page's stylesheets apply. WebKit may run a module before them, and then
// nothing has its size yet: the path would open at its first place, not at tonight's story.
export async function styled(page: Document = document): Promise<void> {
  const links = [...page.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].filter((link) => !link.sheet);
  if (!links.length || page.readyState === 'complete') return;
  const each = links.map((link) => new Promise((resolve) => {
    link.addEventListener('load', resolve, { once: true });
    link.addEventListener('error', resolve, { once: true });
  }));
  // A sheet that failed before this ran says nothing more, so the page's own load ends the wait.
  await Promise.race([Promise.all(each), new Promise((resolve) => { window.addEventListener('load', resolve, { once: true }); })]);
}
