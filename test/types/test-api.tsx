/**
 * Type tests for `react-x11/test`. Not run — compiled. The hand-written
 * declarations drift silently otherwise; this is the only thing that catches
 * it (AGENTS.md, "TypeScript declarations").
 */
import React from 'react';
import {
  renderX11,
  cleanup,
  act,
  waitFor,
  screen,
  within,
  fireEvent,
  userEvent,
  pixelAt,
  expectPixel,
  waitForPixel,
  countPixels,
  isNear,
  toRgb,
  toPNG,
  withFrameClock,
  setAppearance,
  createMockApp,
  fakeMediaDevices,
  windowNodesOf,
  textOf,
  roleOf,
  screenPointOf,
  pointOutsideWindows,
  inspect,
  ownerChainOf,
  sourceOf,
} from '../../src/testing/index.js';
import type { PinnedAppearance } from '../../src/testing/index.js';
import { useSystemAppearance } from '../../src/index.js';
import {
  XK_RETURN,
  XK_ESCAPE,
  keysymOf,
  charOf,
  keysymToUpper,
  MOD,
} from '../../src/keysyms.js';

async function suite() {
  const {
    ctx,
    server,
    windowNode,
    window: ntkWindow,
    getByRole,
    getByText,
    queryByText,
    getAllByRole,
    findByTestName,
    getByPlaceholder,
    rerender,
    unmount,
  } = await renderX11(<box style={{ flexGrow: 1 }} />, {
    width: 320,
    height: 240,
    screen: { width: 1280, height: 800 },
    backend: 'xserver',
    fonts: { 'sans-serif': '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf' },
    wrap: true,
    title: 'a test',
    scale: 2,
  });

  // queries return nodes, and the node API is the public one
  const input = getByRole('textbox');
  const _abs: number = input.abs.width;
  void getByText(/hello/, { exact: false });
  void getByText('hello', { selector: 'text' });
  void getByPlaceholder('Your name');
  const _maybe: unknown = queryByText('nothing');
  const _many: number = getAllByRole('button', { name: 'Save' }).length;
  void (await findByTestName('late', { timeout: 500 }));
  void screen.getByRole('button');
  void within(windowNode).queryAllByRole('option');
  const _text: string = textOf(input);
  const _role: string = roleOf(input);
  // the escape hatch, matching on the element name (#252)
  const _gauges = screen.all((n) => n.kind === 'gauge');
  const _kind: string = input.kind;
  void windowNodesOf(windowNode).length;

  // events
  fireEvent.click(input, { button: 1, modifiers: ['Shift'], dx: 2 });
  fireEvent.wheel(input, { deltaY: 3 });
  fireEvent.key(XK_RETURN, { target: input, modifiers: ['Control'] });
  fireEvent.char('a');
  fireEvent.screenClick(10, 10);
  await userEvent.type(input, 'héllo\n', { skipClick: true });
  await userEvent.tab({ shift: true });
  await userEvent.key(XK_ESCAPE);
  await userEvent.clickOutside();
  await userEvent.hover(input);
  const point = screenPointOf(input, { dx: 1 });
  void (point.x + point.y);
  void pointOutsideWindows(input).x;
  // the raw modifier mask, for a test that would rather not name modifiers
  fireEvent.click(input, { modifiers: MOD.Shift | MOD.Control });

  // pixels
  const rgb = await pixelAt(ctx, 1, 1);
  const _r: number = rgb[0];
  await expectPixel(ctx, 1, 1, '#2980b9', { tolerance: 8 });
  await expectPixel(ctx, 1, 1, [41, 128, 185]);
  await waitForPixel(ctx, 1, 1, '#fff', { timeout: 100, interval: 5 });
  void (await countPixels(ctx, { width: 10, height: 10 }, '#000'));
  void isNear(rgb, '#000', 4);
  void toRgb('#abc');
  void (await toPNG(ctx, null, { width: 10, height: 10 }));

  // the clock
  const clock = withFrameClock(0);
  clock.advance(16);
  clock.set(100);
  const _now: number = clock.now;
  clock.restore();

  // components
  const row = getByComponentOf();
  function getByComponentOf() {
    return screen.getByComponent(/^Task/);
  }
  void screen.getAllByComponent('TaskRow').length;
  void screen.queryByComponent((name) => name.startsWith('T'));
  void (await screen.findByComponent('TaskRow', { timeout: 200 }));
  const _chain: string[] = ownerChainOf(row);
  const _source: number | undefined = sourceOf(row)?.line;
  const inspected = await inspect(row);
  const _name: string | null = inspected.name;
  void inspected.props?.label;
  const hook = inspected.hooks[0];
  const _editable: boolean = hook.editable;
  void hook.subHooks.length;
  await inspected.setHook(0, 41);
  await inspected.setHook(0, ['nested', 'deep'], 'zz');

  // keysyms
  const _k: number = keysymOf('é');
  const _c: string = charOf(0xe9);
  const _cyrillic: string = charOf(0x6ca);
  const _upper: number = keysymToUpper(0x6ca);

  // the server is null on the mock backend, so it has to be narrowed
  if (server) server.injectPointerMove(1, 1);
  void ntkWindow?.id;

  // the desktop's appearance, pinned from the first render and changed live
  await renderX11(<box />, {
    colorScheme: 'dark',
    appearance: { reducedMotion: true, contrast: 'high', accent: '#f7821b' },
  });
  await renderX11(<box />, { colorScheme: 'system' });
  // mounted under StrictMode, as createRoot({ strictMode }) mounts
  await renderX11(<box />, { strictMode: true });
  // @ts-expect-error — on or off
  await renderX11(<box />, { strictMode: 'on' });
  await setAppearance({ reducedMotion: false, accent: null, palette: null });
  const pin: PinnedAppearance = { colorScheme: 'no-preference' };
  await setAppearance(pin);
  // what a component reads back under a pin
  const _pinned: boolean = useSystemAppearance().source === 'test';

  await act(() => {});
  // resolves with what the callback returned, laid out, so a click lands
  const found = await waitFor(() => getByRole('button'));
  await userEvent.click(found);
  await rerender(<box />);
  await unmount();
  await cleanup();
  void createMockApp();
}

// @ts-expect-error — 'popup' is not one of the backends
const _badBackend = renderX11(<box />, { backend: 'popup' });
// @ts-expect-error — a keysym is a number, not a character
const _badKey = fireEvent.key('a');
// @ts-expect-error — a typo pins nothing, so it does not compile either
const _badPin = setAppearance({ reduceMotion: true });
// @ts-expect-error — `source` reads 'test' under a pin; it is not settable
const _badSource = setAppearance({ source: 'portal' });
// @ts-expect-error — contrast is 'normal' or 'high'
const _badContrast = renderX11(<box />, { appearance: { contrast: 'more' } });

export default suite;

// fakeMediaDevices: a camera, a microphone, a speaker and a screen that are
// not there, and what a test reads and makes them do
{
  const app = createMockApp();
  const fake = fakeMediaDevices(app, { cameras: 2, permission: 'prompt' });
  fake.last('video')?.tick();
  fake.unplug('fake-camera');
  fake.setPermission('camera', 'denied');
  fake.pickerAnswer = null;
  const heard: Float32Array | undefined = fake.outputs[0]?.samples();
  fake.outputs[0]?.advance(0.02);
  // @ts-expect-error — not a permission a device is gated on
  fake.setPermission('calendars', 'denied');
  void heard;
}
