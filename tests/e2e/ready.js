// Vypiš skutečnou chybu startu i na adaptéru, který odmítl grafickou pipeline.
export async function waitForGame(page) {
  const result = await page.waitForFunction(() => {
    const message = document.getElementById('loadtext')?.textContent ?? '';
    return window.__ready || (message.startsWith('Hru se nepodařilo spustit') && message);
  });
  const status = await result.jsonValue();
  if (status !== true) throw new Error(status);
}

export async function selectGarage(page) {
  await openPause(page);
  await page.locator('#btn-map').click();
  await page.getByRole('searchbox').fill('Garáž u hlavního nádraží');
  await page.getByRole('button', { name: 'Garáž u hlavního nádraží', exact: true }).click();
}

export async function openPause(page) {
  if (await page.locator('#menu[data-screen="start"]').isVisible()) await page.locator('#btn-play').click();
  if (!(await page.locator('#menu').isVisible())) await page.locator('#btn-menu').click();
}
