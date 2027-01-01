// A pane with a popup open on one of its own boxes from the first commit,
// and no text anywhere, so it needs no fonts.
import React, { useRef } from 'react';

const h = React.createElement;

export default function AnchoredPane() {
  const mark = useRef(null);
  return h(
    'box',
    { style: { padding: 20, alignItems: 'flex-start' } },
    h('box', { ref: mark, style: { width: 60, height: 10 } }),
    h('popup', {
      anchor: { to: mark, placement: 'bottom', offset: 0 },
      width: 80,
      height: 20,
    }),
  );
}
