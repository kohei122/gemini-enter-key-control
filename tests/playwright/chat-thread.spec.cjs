const { test, expect } = require('./helpers/extension.cjs');

const state = page => page.evaluate(() => window.fixture);
const openThread = async (harness, settings) => {
  await harness.open('chat', 'chat-thread', settings);
  return { page: harness.page, reply: harness.page.getByTestId('reply') };
};

test('Google Chat thread: Enter only adds a newline, Shift+Enter clicks only reply', async ({ harness }) => {
  const { page, reply } = await openThread(harness);
  await page.getByTestId('editor').fill('main draft');
  await reply.fill('first');
  await reply.press('End');
  await reply.press('Enter');
  await expect.poll(async () => (await state(page)).newlines).toBe(1);
  await page.keyboard.type('second');
  expect(await reply.innerText()).toBe('first\nsecond');
  expect(await state(page)).toMatchObject({ nativeEnters: 0, submits: 0 });
  await reply.press('Shift+Enter');
  expect((await state(page)).clicks).toEqual(['reply-send']);
  expect(await page.getByTestId('editor').innerText()).toBe('main draft');
  await page.getByTestId('editor').press('Shift+Enter');
  expect((await state(page)).clicks).toEqual(['reply-send', 'send']);
});

for (const problem of ['missing', 'disabled', 'ambiguous']) {
  test('Google Chat thread unsafe send target: ' + problem, async ({ harness }) => {
    const { page, reply } = await openThread(harness);
    await page.locator('#reply-send').evaluate((button, problem) => {
      if (problem === 'missing') button.remove();
      if (problem === 'disabled') button.disabled = true;
      if (problem === 'ambiguous') {
        const duplicate = button.cloneNode(true);
        duplicate.id = 'duplicate';
        duplicate.hidden = true;
        button.after(duplicate);
      }
    }, problem);
    await reply.fill('reply draft');
    await reply.press('Shift+Enter');
    expect((await state(page)).clicks).toEqual([]);
  });
}

test('Google Chat thread: matching wrapper without a valid topic is not hijacked', async ({ harness }) => {
  const { page, reply } = await openThread(harness);
  await page.locator('#reply-root').evaluate(root => root.setAttribute('data-topic-id', ''));
  await reply.fill('draft');
  await reply.press('Enter');
  expect(await state(page)).toMatchObject({ nativeEnters: 1, submits: 0 });
});

test('Google Chat thread: active candidate menu retains Enter', async ({ harness }) => {
  const { page, reply } = await openThread(harness);
  await reply.evaluate(e => e.setAttribute('aria-activedescendant', 'candidate'));
  await reply.fill('draft');
  await reply.press('Enter');
  expect(await state(page)).toMatchObject({ nativeEnters: 1, submits: 0 });
});

test('Google Chat thread: service off does not intercept Enter', async ({ harness }) => {
  const { page, reply } = await openThread(harness, { googleChatEnabled: false });
  await reply.fill('draft');
  await reply.press('Enter');
  expect(await state(page)).toMatchObject({ nativeEnters: 1, submits: 0 });
});
