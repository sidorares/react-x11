// The pane the pane-promotion tests mount: one box that animates its
// background — a transition, or with `loop` a loop — in the scene `variant`
// names: alone, with its own child, under a later sibling, inside a faded
// box, inside two rounded clips, as a row of a scroll pane, or a `<stage>`
// element (registered by the test) offering parts instead.
import React from 'react';

const h = React.createElement;

const at = (left, top, width, height, more = {}) => ({
  position: 'absolute',
  left,
  top,
  width,
  height,
  ...more,
});

export default function PromotePane({
  variant = 'plain',
  color = '#ff0000',
  loop = false,
}) {
  const motion = loop
    ? {
        animation: {
          backgroundColor: { to: '#00ff00', duration: 900, alternate: true },
        },
      }
    : { transition: { backgroundColor: 120 } };
  const target = h(
    'box',
    {
      key: 'target',
      style: at(10, 10, 40, 20, { backgroundColor: color, ...motion }),
    },
    variant === 'raster'
      ? h('box', {
          key: 'child',
          style: at(2, 2, 10, 10, { backgroundColor: '#0000ff' }),
        })
      : null,
  );
  const fill = at(0, 0, 200, 120);
  switch (variant) {
    case 'cover':
      return h(
        'box',
        { style: fill },
        target,
        h('box', {
          key: 'over',
          style: at(20, 15, 40, 20, { backgroundColor: '#000000' }),
        }),
      );
    case 'faded':
      return h('box', { style: at(0, 0, 150, 100, { opacity: 0.5 }) }, target);
    case 'round':
      return h(
        'box',
        {
          style: at(0, 0, 60, 40, { overflow: 'hidden', borderRadius: 12 }),
        },
        h(
          'box',
          {
            style: at(0, 0, 58, 38, { overflow: 'hidden', borderRadius: 12 }),
          },
          target,
        ),
      );
    case 'scroll':
      return h(
        'box',
        { style: { width: 200, height: 100, overflow: 'scroll' } },
        h('box', {
          key: 'row',
          style: {
            height: 20,
            flexShrink: 0,
            backgroundColor: color,
            ...motion,
          },
        }),
        h('box', { key: 'rest', style: { height: 1000, flexShrink: 0 } }),
      );
    case 'stage':
      return h('stage', { style: fill });
    default:
      return h('box', { style: fill }, target);
  }
}
