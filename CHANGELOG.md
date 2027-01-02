# Changelog

## [3.22.0](https://github.com/sidorares/react-x11/compare/v3.21.5...v3.22.0) (2027-01-02)


### Features

* **wayland:** &lt;window titleBar="overlay"&gt; draws the app up into the frame ([#1180](https://github.com/sidorares/react-x11/issues/1180)) ([8fac261](https://github.com/sidorares/react-x11/commit/8fac2612186ca90a754fd309be230cf3dc019a10))

## [3.21.5](https://github.com/sidorares/react-x11/compare/v3.21.4...v3.21.5) (2027-01-01)


### Bug Fixes

* a Wayland window's title is drawn at its size at an output scale above 1, where it was small letters spread apart ([#1176](https://github.com/sidorares/react-x11/issues/1176)) ([20c6e4e](https://github.com/sidorares/react-x11/commit/20c6e4edbdd7a2085734c1c5fb02e07cbdf6d755))
* drag previews on Linux: an X11 preview no longer swallows the drop, and Wayland draws one and reports where the pointer is ([#1175](https://github.com/sidorares/react-x11/issues/1175)) ([aa9bc64](https://github.com/sidorares/react-x11/commit/aa9bc64b1aa6f070396146c3311fe08afcf3a975))
* **wayland:** even-odd rect fills, Surface.bytes, and UTF-8 paste ([#1174](https://github.com/sidorares/react-x11/issues/1174)) ([9ec25cd](https://github.com/sidorares/react-x11/commit/9ec25cd771e925deb1394123b54e888870d8c7a7))

## [3.21.4](https://github.com/sidorares/react-x11/compare/v3.21.3...v3.21.4) (2027-01-01)


### Bug Fixes

* a menu in a &lt;Frame&gt; pane opens where the pane is after the window moves, where on X11 it opened at the window's old place ([#1172](https://github.com/sidorares/react-x11/issues/1172)) ([7ea1c9b](https://github.com/sidorares/react-x11/commit/7ea1c9ba4f690a8f25ac06cc10708606fe1ae08a))

## [3.21.3](https://github.com/sidorares/react-x11/compare/v3.21.2...v3.21.3) (2027-01-01)


### Bug Fixes

* a &lt;Frame&gt; pane's first frame is drawn at its box's size, not at 400 by 300 ([#1170](https://github.com/sidorares/react-x11/issues/1170)) ([722a584](https://github.com/sidorares/react-x11/commit/722a584e7e4b2c4261b9de6791c40da88b5e5b0f))

## [3.21.2](https://github.com/sidorares/react-x11/compare/v3.21.1...v3.21.2) (2026-12-31)


### Bug Fixes

* on macOS a part on a layer is shown from an IOSurface, so painting it again copies nothing at the commit ([#1168](https://github.com/sidorares/react-x11/issues/1168)) ([31f1cef](https://github.com/sidorares/react-x11/commit/31f1cefdfddf75b783bc163e294a36e1a451767d))

## [3.21.1](https://github.com/sidorares/react-x11/compare/v3.21.0...v3.21.1) (2026-12-31)


### Bug Fixes

* **deps:** the title bar works on macOS, with @windowkit/appkit ^0.43.0 ([#1166](https://github.com/sidorares/react-x11/issues/1166)) ([9b7cd68](https://github.com/sidorares/react-x11/commit/9b7cd687d37be871c6cf9e24f3ad45643cbc9d7b))

## [3.21.0](https://github.com/sidorares/react-x11/compare/v3.20.1...v3.21.0) (2026-12-31)


### Features

* a window can draw in its title bar, as a browser does with its tabs ([#1164](https://github.com/sidorares/react-x11/issues/1164)) ([6153d8b](https://github.com/sidorares/react-x11/commit/6153d8b86a652f2007bbeec57ca71be04ac9f1d3))

## [3.20.1](https://github.com/sidorares/react-x11/compare/v3.20.0...v3.20.1) (2026-12-30)


### Bug Fixes

* **cocoa:** a long paragraph in a variable face keeps its font's rules ([#1162](https://github.com/sidorares/react-x11/issues/1162)) ([803c2f6](https://github.com/sidorares/react-x11/commit/803c2f667bb9e308a546c3644b01c4d0bea74840))
* **deps:** picture cursors on macOS and Windows, with @windowkit/appkit ^0.42.0, @windowkit/win32 ^0.0.10 and ntk ^8.34.0 ([#1161](https://github.com/sidorares/react-x11/issues/1161)) ([d6c62c0](https://github.com/sidorares/react-x11/commit/d6c62c0adbd60af4a1dc15af23e647168e65719c))

## [3.20.0](https://github.com/sidorares/react-x11/compare/v3.19.0...v3.20.0) (2026-12-30)


### Features

* picture cursors, and a captured element can answer for its cursor ([#1159](https://github.com/sidorares/react-x11/issues/1159)) ([b3e7c2d](https://github.com/sidorares/react-x11/commit/b3e7c2d9395c6efb20bea156cc52991ca1fafe34))

## [3.19.0](https://github.com/sidorares/react-x11/compare/v3.18.1...v3.19.0) (2026-12-29)


### Features

* a &lt;textarea&gt; justifies, keeps break-spaces, and has a bar across ([#1156](https://github.com/sidorares/react-x11/issues/1156)) ([38c974e](https://github.com/sidorares/react-x11/commit/38c974e04f4956b3e2d89498b4c5463a01865218))


### Bug Fixes

* **cocoa:** a caret is as tall as its text, not its line ([#1158](https://github.com/sidorares/react-x11/issues/1158)) ([5ee9044](https://github.com/sidorares/react-x11/commit/5ee904472af387a3a6525a7ad5bdec7db0ddb936))

## [3.18.1](https://github.com/sidorares/react-x11/compare/v3.18.0...v3.18.1) (2026-12-28)


### Bug Fixes

* **cocoa:** a paragraph too long for CoreText keeps its font's rules ([#1154](https://github.com/sidorares/react-x11/issues/1154)) ([f3bd12c](https://github.com/sidorares/react-x11/commit/f3bd12c1de3445c4f8d6c3b3c734c2613c840f29))

## [3.18.0](https://github.com/sidorares/react-x11/compare/v3.17.0...v3.18.0) (2026-12-28)


### Features

* break lines by Unicode 18 rules, with linebreak 2 ([#1124](https://github.com/sidorares/react-x11/issues/1124)) ([60cc228](https://github.com/sidorares/react-x11/commit/60cc22873b4c5b2a5b21920922958655a3bc5808))


### Bug Fixes

* **cocoa:** move an app started under --import onto the worker on Node 26.14, and test on Node 26 ([#1147](https://github.com/sidorares/react-x11/issues/1147)) ([a6a7576](https://github.com/sidorares/react-x11/commit/a6a7576330644cf54056e7d4883f538a8a846201))
* the development style check keeps no object it was handed ([#1153](https://github.com/sidorares/react-x11/issues/1153)) ([ee5cf33](https://github.com/sidorares/react-x11/commit/ee5cf33dd582ccf20e82776f82bdf555d9589f4f))

## [3.17.0](https://github.com/sidorares/react-x11/compare/v3.16.2...v3.17.0) (2026-12-19)


### Features

* **cocoa:** VoiceOver reads and drives a Cocoa-backend app, through an NSAccessibility bridge on by default ([#1141](https://github.com/sidorares/react-x11/issues/1141)) ([ce80bd4](https://github.com/sidorares/react-x11/commit/ce80bd43cc2b37e50442e002719f955f49ffb73f))

## [3.16.2](https://github.com/sidorares/react-x11/compare/v3.16.1...v3.16.2) (2026-12-17)


### Bug Fixes

* a ContextMenu in a subtree zoomed with `scale` opens at the pointer, where it opened up and to the left of it ([#1139](https://github.com/sidorares/react-x11/issues/1139)) ([46d19a2](https://github.com/sidorares/react-x11/commit/46d19a2b0edc1e2687fc3c9baa17fb814911d3f6))

## [3.16.1](https://github.com/sidorares/react-x11/compare/v3.16.0...v3.16.1) (2026-12-16)


### Bug Fixes

* **cocoa:** a gradient strokeStyle strokes with the gradient, where the native context stroked it in black ([#1137](https://github.com/sidorares/react-x11/issues/1137)) ([24c9e5c](https://github.com/sidorares/react-x11/commit/24c9e5c9390b210d8829cb1fa66025a1a46cde44))

## [3.16.0](https://github.com/sidorares/react-x11/compare/v3.15.1...v3.16.0) (2026-12-15)


### Features

* **textinput:** highlights paint ranges of a field's value with a background and a text colour of their own ([#1135](https://github.com/sidorares/react-x11/issues/1135)) ([0eee625](https://github.com/sidorares/react-x11/commit/0eee62583f92d682340d2d8e509af4ba31988876))


### Bug Fixes

* the Wayland backend names the Mesa packages to install when a GPU library is missing ([#1133](https://github.com/sidorares/react-x11/issues/1133)) ([20e9daf](https://github.com/sidorares/react-x11/commit/20e9dafcd78c91d38a649ce3205346bd96c08db5))

## [3.15.1](https://github.com/sidorares/react-x11/compare/v3.15.0...v3.15.1) (2026-12-15)


### Bug Fixes

* dev's compile error is one line, its windows stay out of React DevTools and belong to the app's window, and WM_NAME carries titles past Latin-1 ([#1131](https://github.com/sidorares/react-x11/issues/1131)) ([599281d](https://github.com/sidorares/react-x11/commit/599281df0b385790295f527156cccdb5b78d9b37))

## [3.15.0](https://github.com/sidorares/react-x11/compare/v3.14.1...v3.15.0) (2026-12-14)


### Features

* StrictMode on the root — createRoot({ strictMode }), REACT_X11_STRICT_MODE, on under react-x11 dev ([#1129](https://github.com/sidorares/react-x11/issues/1129)) ([5615404](https://github.com/sidorares/react-x11/commit/56154042cff28e971d97bc77e4275167904d1263))


### Bug Fixes

* an X11 window born with appId carries WM_CLASS from its first map, and one with none takes the registered app id ([#1128](https://github.com/sidorares/react-x11/issues/1128)) ([f571eab](https://github.com/sidorares/react-x11/commit/f571eab75354dd57a38b95319665cbc59c96114d))

## [3.14.1](https://github.com/sidorares/react-x11/compare/v3.14.0...v3.14.1) (2026-12-14)


### Bug Fixes

* dev's compile-error window drops terminal colour codes, and the top-level-call error names a fix that works ([#1126](https://github.com/sidorares/react-x11/issues/1126)) ([5b5d4f8](https://github.com/sidorares/react-x11/commit/5b5d4f8ff5bf3b3c056df7f7dbcdf78ffd9d2a78))

## [3.14.0](https://github.com/sidorares/react-x11/compare/v3.13.0...v3.14.0) (2026-12-13)


### Features

* canPlayMediaType says whether the platform player plays a MIME type with its codecs, as a page's canPlayType asks ([#1121](https://github.com/sidorares/react-x11/issues/1121)) ([151fe20](https://github.com/sidorares/react-x11/commit/151fe2006b222db2f196d19dcf068ca99210f249))

## [3.13.0](https://github.com/sidorares/react-x11/compare/v3.12.0...v3.13.0) (2026-12-09)


### Features

* draw lists — canvas commands run by the context in one call, over @windowkit/appkit's ctxDrawList ([#1119](https://github.com/sidorares/react-x11/issues/1119)) ([a6ebbf7](https://github.com/sidorares/react-x11/commit/a6ebbf7d3087fae4cbb8632a637dd2a8991d90c4))

## [3.12.0](https://github.com/sidorares/react-x11/compare/v3.11.1...v3.12.0) (2026-12-08)


### Features

* **cocoa:** fonts.layout hands ntk's overflowWrap 'normal' to the bridge ([#1117](https://github.com/sidorares/react-x11/issues/1117)) ([b5706e0](https://github.com/sidorares/react-x11/commit/b5706e0572b9b5580ff18776be753c97cd968dd8))

## [3.11.1](https://github.com/sidorares/react-x11/compare/v3.11.0...v3.11.1) (2026-12-07)


### Bug Fixes

* **cocoa:** a character the first loaded family lacks is set in the next one the list names, at its face nearest the weight ([#1115](https://github.com/sidorares/react-x11/issues/1115)) ([d0233b6](https://github.com/sidorares/react-x11/commit/d0233b6b5c000434db68cf71bcf7527cd4542c51))

## [3.11.0](https://github.com/sidorares/react-x11/compare/v3.10.0...v3.11.0) (2026-12-07)


### Features

* videoCodecs(app) — H.264 and HEVC coded a frame at a time by the platform ([#1113](https://github.com/sidorares/react-x11/issues/1113)) ([97e8ceb](https://github.com/sidorares/react-x11/commit/97e8ceb20ad9515734b6d8c64ff00b1203fc901b))

## [3.10.0](https://github.com/sidorares/react-x11/compare/v3.9.0...v3.10.0) (2026-12-06)


### Features

* run SVG filter graphs on the GPU through ctx.drawFilterGraph on macOS ([#1108](https://github.com/sidorares/react-x11/issues/1108)) ([6519007](https://github.com/sidorares/react-x11/commit/6519007769571edd548acadf8f85becdbe27b962))

## [3.9.0](https://github.com/sidorares/react-x11/compare/v3.8.2...v3.9.0) (2026-12-06)


### Features

* **components:** pass onFocus and onBlur through Checkbox and Radio ([#1105](https://github.com/sidorares/react-x11/issues/1105)) ([2b20d63](https://github.com/sidorares/react-x11/commit/2b20d63cf6f48508583eb91f6bd5dc67985c4457))

## [3.8.2](https://github.com/sidorares/react-x11/compare/v3.8.1...v3.8.2) (2026-12-05)


### Bug Fixes

* **dev:** stand the excerpt's caret under its column, not a character to the right ([#1103](https://github.com/sidorares/react-x11/issues/1103)) ([3b1e402](https://github.com/sidorares/react-x11/commit/3b1e402983a147bb217485200316e57517b440d9))

## [3.8.1](https://github.com/sidorares/react-x11/compare/v3.8.0...v3.8.1) (2026-12-05)


### Bug Fixes

* **dev:** name the return that drew nothing or that React refused, never a line of React DevTools ([#1101](https://github.com/sidorares/react-x11/issues/1101)) ([7360f42](https://github.com/sidorares/react-x11/commit/7360f42fa1722f52d593c8348147f97138d9773c))

## [3.8.0](https://github.com/sidorares/react-x11/compare/v3.7.6...v3.8.0) (2026-12-04)


### Features

* **dev:** say so in a window when the app renders nothing; name the root provider in DevTools ([#1099](https://github.com/sidorares/react-x11/issues/1099)) ([64d0699](https://github.com/sidorares/react-x11/commit/64d0699b42c0e2ade0eb1e734e410fff0fbfadff))

## [3.7.6](https://github.com/sidorares/react-x11/compare/v3.7.5...v3.7.6) (2026-12-04)


### Bug Fixes

* **dev:** an excerpt click opens the column clicked on a 2x display, at the start of the token ([#1097](https://github.com/sidorares/react-x11/issues/1097)) ([bd23f5b](https://github.com/sidorares/react-x11/commit/bd23f5bb902516a36115ec9f8eaf47fa68428fb0))

## [3.7.5](https://github.com/sidorares/react-x11/compare/v3.7.4...v3.7.5) (2026-12-04)


### Bug Fixes

* **dev:** error window — open the component over another package's frame; colour the excerpt and open the clicked character ([#1094](https://github.com/sidorares/react-x11/issues/1094)) ([763e7e0](https://github.com/sidorares/react-x11/commit/763e7e0493d4ed39daf830b7dd63328d60c4acde))

## [3.7.4](https://github.com/sidorares/react-x11/compare/v3.7.3...v3.7.4) (2026-12-03)


### Bug Fixes

* **cli:** let npx run Electron's install script for --devtools under npm 12 ([#1089](https://github.com/sidorares/react-x11/issues/1089)) ([31735e6](https://github.com/sidorares/react-x11/commit/31735e646424998260a936717435060ac2612282))
* **dev:** point a bare-string error at its component, name the version a hand-over runs, offer a missing file ([#1090](https://github.com/sidorares/react-x11/issues/1090)) ([fa7406b](https://github.com/sidorares/react-x11/commit/fa7406bbca807a1e142653e09b67cba654955772))

## [3.7.3](https://github.com/sidorares/react-x11/compare/v3.7.2...v3.7.3) (2026-12-03)


### Bug Fixes

* **editor:** read async stack frames, and find the editor rather than assume Cursor ([#1087](https://github.com/sidorares/react-x11/issues/1087)) ([3f7f281](https://github.com/sidorares/react-x11/commit/3f7f281826de2670681b4c5a0b89549f32f6ec1b))

## [3.7.2](https://github.com/sidorares/react-x11/compare/v3.7.1...v3.7.2) (2026-12-03)


### Bug Fixes

* **cocoa:** a layer given back comes down with the bitmap that draws it ([#1084](https://github.com/sidorares/react-x11/issues/1084)) ([e96b217](https://github.com/sidorares/react-x11/commit/e96b217e3fa8c8efce7d853a655f2e7c731c169e))
* **cocoa:** a reach with no area covers no promoted node ([#1085](https://github.com/sidorares/react-x11/issues/1085)) ([2ec6dc1](https://github.com/sidorares/react-x11/commit/2ec6dc1877da6cb557e642a2dc9fb9b27d56149a))

## [3.7.1](https://github.com/sidorares/react-x11/compare/v3.7.0...v3.7.1) (2026-12-03)


### Bug Fixes

* **cocoa:** a subtree that draws nothing covers no promoted node ([#1082](https://github.com/sidorares/react-x11/issues/1082)) ([c355d27](https://github.com/sidorares/react-x11/commit/c355d27fe8ea77b8d1cdbe1a71fe7339a9d71fe0))

## [3.7.0](https://github.com/sidorares/react-x11/compare/v3.6.0...v3.7.0) (2026-12-03)


### Features

* **cocoa:** layer promotion in a &lt;Frame&gt; pane, its layers made by the host ([#1080](https://github.com/sidorares/react-x11/issues/1080)) ([cac80ea](https://github.com/sidorares/react-x11/commit/cac80ea468f6f8c652e06bad476a661f265c1aeb))

## [3.6.0](https://github.com/sidorares/react-x11/compare/v3.5.0...v3.6.0) (2026-12-02)


### Features

* **cli:** react-x11 dev compiles TypeScript, and --devtools opens React DevTools ([#1078](https://github.com/sidorares/react-x11/issues/1078)) ([562db59](https://github.com/sidorares/react-x11/commit/562db596b58cd060a35d1af88bb33761c4d4a45b))

## [3.5.0](https://github.com/sidorares/react-x11/compare/v3.4.0...v3.5.0) (2026-12-02)


### Features

* invalidateMeasure takes claim: false, so an element can say what changed, and a rect claimed in the layout pass lands where the node did ([#1075](https://github.com/sidorares/react-x11/issues/1075)) ([788ad4c](https://github.com/sidorares/react-x11/commit/788ad4c81a640f93212e6968ec184ba91cfab61a))

## [3.4.0](https://github.com/sidorares/react-x11/compare/v3.3.0...v3.4.0) (2026-12-01)


### Features

* text-overflow on &lt;textinput&gt; and &lt;textarea&gt;, and a &lt;textarea&gt; that does not wrap ([#1070](https://github.com/sidorares/react-x11/issues/1070)) ([d208405](https://github.com/sidorares/react-x11/commit/d208405dd32e60ba82749179800d5ee8111feddb))


### Bug Fixes

* **cocoa:** the first family in a font list that resolves wins, loaded or not ([#1073](https://github.com/sidorares/react-x11/issues/1073)) ([717397e](https://github.com/sidorares/react-x11/commit/717397e36e0f65f569f902a6f687855689e88480))
* **deps:** ntk ^8.30.3, so a face loadFont registered lends glyphs only to text whose family list names it, and a glyph's ascender lands on a whole pixel ([#1072](https://github.com/sidorares/react-x11/issues/1072)) ([8aa7a5e](https://github.com/sidorares/react-x11/commit/8aa7a5e4404e4c72fbc0cd47bc7b51c6d1722933))

## [3.3.0](https://github.com/sidorares/react-x11/compare/v3.2.1...v3.3.0) (2026-11-25)


### Features

* decode AVIF under Node through the optional @jsquash/avif ([#1066](https://github.com/sidorares/react-x11/issues/1066)) ([2ed7e6f](https://github.com/sidorares/react-x11/commit/2ed7e6f86b72ce7a2f441a1879f8d15989772b46))


### Bug Fixes

* **cocoa:** a press whose release AppKit's live-resize loop took is released when the resize ends ([#1065](https://github.com/sidorares/react-x11/issues/1065)) ([8b19935](https://github.com/sidorares/react-x11/commit/8b199353312b93d33a6c19263c74d20ce75a2e79))

## [3.2.1](https://github.com/sidorares/react-x11/compare/v3.2.0...v3.2.1) (2026-11-25)


### Bug Fixes

* **scroll:** the wheel latches to the pane a gesture started on and chains per axis from where each pane is ([#1063](https://github.com/sidorares/react-x11/issues/1063)) ([399ee17](https://github.com/sidorares/react-x11/commit/399ee1722ec82e5176af41da7f1ec6100a7e702f))

## [3.2.0](https://github.com/sidorares/react-x11/compare/v3.1.0...v3.2.0) (2026-11-25)


### Features

* **cocoa:** the 2d context's readPixels, getImageData's bytes now ([#1061](https://github.com/sidorares/react-x11/issues/1061)) ([f603fc3](https://github.com/sidorares/react-x11/commit/f603fc3a7ed110fc818d143eb0e43c32cbbd0191))

## [3.1.0](https://github.com/sidorares/react-x11/compare/v3.0.1...v3.1.0) (2026-11-24)


### Features

* **cocoa:** a LayerSurface, a surface an element draws into and a sprite part shows on a layer as it is ([#1059](https://github.com/sidorares/react-x11/issues/1059)) ([73892d8](https://github.com/sidorares/react-x11/commit/73892d85d5e4e737fb216939e14cb5ee7d9dfc22))

## [3.0.1](https://github.com/sidorares/react-x11/compare/v3.0.0...v3.0.1) (2026-11-23)


### Bug Fixes

* **glarea:** a surface is cut to its clipping ancestors on Cocoa ([#1057](https://github.com/sidorares/react-x11/issues/1057)) ([85a11d7](https://github.com/sidorares/react-x11/commit/85a11d74b3d159fffe0738c741b44b9c3b04c258))

## [3.0.0](https://github.com/sidorares/react-x11/compare/v2.58.1...v3.0.0) (2026-11-13)


### ⚠ BREAKING CHANGES

* `onDismiss` takes a `DismissEvent` (`reason: 'press' | 'focus'`) instead of a `MouseEvent`, and fires when the user leaves the app as well as on a press outside.

### Features

* **styles:** visibility: 'hidden', a subtree laid out and never drawn or reached ([#1052](https://github.com/sidorares/react-x11/issues/1052)) ([0957f38](https://github.com/sidorares/react-x11/commit/0957f384b0211d3ebf55b4b8286915f9002ec659))


### Bug Fixes

* a grabbing popup is dismissed when the user switches to another application, so a menu is no longer left drawn over it on macOS ([#1051](https://github.com/sidorares/react-x11/issues/1051)) ([7d01432](https://github.com/sidorares/react-x11/commit/7d0143268d180096cc2336e879c41a5e3f3cf5f3))

## [2.58.1](https://github.com/sidorares/react-x11/compare/v2.58.0...v2.58.1) (2026-11-10)


### Performance Improvements

* **cocoa:** an image drawn under ctx.filter goes through the bridge's ctxDrawSurfaceFiltered where it has one ([#1049](https://github.com/sidorares/react-x11/issues/1049)) ([b10dfbf](https://github.com/sidorares/react-x11/commit/b10dfbf72669fd3b02f32c5c76a1643bac77a971))

## [2.58.0](https://github.com/sidorares/react-x11/compare/v2.57.0...v2.58.0) (2026-11-08)


### Features

* **media:** capture in Frame panes on macOS, and getDisplayMedia over ScreenCaptureKit streams ([#1043](https://github.com/sidorares/react-x11/issues/1043)) ([3405293](https://github.com/sidorares/react-x11/commit/3405293a4560e0adb60aec706c227e80d3177bb0))


### Bug Fixes

* **deps:** @windowkit/appkit ^0.33.0, so getDisplayMedia streams a display or a window on a Mac, where 2.57's range admitted no bridge with ScreenCaptureKit's stream verbs ([#1045](https://github.com/sidorares/react-x11/issues/1045)) ([5d18204](https://github.com/sidorares/react-x11/commit/5d18204d0963f6a2c74d6381da669ca88a1fd9aa))

## [2.57.0](https://github.com/sidorares/react-x11/compare/v2.56.5...v2.57.0) (2026-11-08)


### Features

* **media:** cameras, microphones, audio out and screenshots on macOS, over @windowkit/appkit 0.31.0 ([#1040](https://github.com/sidorares/react-x11/issues/1040)) ([c56f9b1](https://github.com/sidorares/react-x11/commit/c56f9b14d973534619b7c07b20655d946cad6317))
* **media:** cameras, microphones, the screen and audio out — core's half of media capture ([#1038](https://github.com/sidorares/react-x11/issues/1038)) ([7edc79a](https://github.com/sidorares/react-x11/commit/7edc79ad61ea590a3714a45247e73ad3c601115e))
* **media:** other applications' sound — system-audio devices over CoreAudio's process taps on macOS, a permission of their own, and getDisplayMedia's audio paired with them ([#1042](https://github.com/sidorares/react-x11/issues/1042)) ([e129004](https://github.com/sidorares/react-x11/commit/e1290042f42b37a2955bd70cb5c9aae7fde3b848))


### Bug Fixes

* **media:** screenCapture says whether getDisplayMedia can stream, and a lab tries every capture capability ([#1041](https://github.com/sidorares/react-x11/issues/1041)) ([d1d587d](https://github.com/sidorares/react-x11/commit/d1d587dca65a2b1e56a3f0230865ce12f46f55e0))

## [2.56.5](https://github.com/sidorares/react-x11/compare/v2.56.4...v2.56.5) (2026-11-04)


### Bug Fixes

* **scroll:** a scroll pane inside another one moves its rows when it scrolls ([#1035](https://github.com/sidorares/react-x11/issues/1035)) ([bac4db8](https://github.com/sidorares/react-x11/commit/bac4db815aff85d0a14eaea69b58ee78f02d8717))

## [2.56.4](https://github.com/sidorares/react-x11/compare/v2.56.3...v2.56.4) (2026-11-04)


### Bug Fixes

* **textarea:** a click on the placeholder puts the caret where typing goes ([#1033](https://github.com/sidorares/react-x11/issues/1033)) ([069106f](https://github.com/sidorares/react-x11/commit/069106ff23d090c3cd0806332ea62aa824119282))

## [2.56.3](https://github.com/sidorares/react-x11/compare/v2.56.2...v2.56.3) (2026-11-02)


### Bug Fixes

* **events:** a press moves the focus after its handlers and not where one cancelled it, where it moved first and preventDefault kept nothing ([#1029](https://github.com/sidorares/react-x11/issues/1029)) ([7b755e8](https://github.com/sidorares/react-x11/commit/7b755e800da8a6eb70a42e5846492d3175260299)), closes [#1028](https://github.com/sidorares/react-x11/issues/1028)

## [2.56.2](https://github.com/sidorares/react-x11/compare/v2.56.1...v2.56.2) (2026-11-01)


### Performance Improvements

* **scroll:** pinned repairs stay apart, where a sticky header over a sticky sidebar made every scroll a repaint of the window ([#1022](https://github.com/sidorares/react-x11/issues/1022)) ([c6726a4](https://github.com/sidorares/react-x11/commit/c6726a4df170478e397f469fd3b4d03be23ccb5a))

## [2.56.1](https://github.com/sidorares/react-x11/compare/v2.56.0...v2.56.1) (2026-10-27)


### Bug Fixes

* **textarea:** its lines are spaced by its lineHeight, as a text's are ([#1020](https://github.com/sidorares/react-x11/issues/1020)) ([0260a8d](https://github.com/sidorares/react-x11/commit/0260a8d266a6edb4755a8f9d79c9ebc66b20d196))

## [2.56.0](https://github.com/sidorares/react-x11/compare/v2.55.2...v2.56.0) (2026-10-27)


### Features

* &lt;audio src&gt;, the platform's player without a picture ([#1019](https://github.com/sidorares/react-x11/issues/1019)) ([0f6fd9e](https://github.com/sidorares/react-x11/commit/0f6fd9e0d5b6604c0b1ee544c9a0df0288bb92ca))
* **textinput:** mask draws a field's text as one character for each of its own, as a browser's password field does ([#1017](https://github.com/sidorares/react-x11/issues/1017)) ([c5ba7a0](https://github.com/sidorares/react-x11/commit/c5ba7a02fa74fae6261711feceaf022872b3f372))

## [2.55.2](https://github.com/sidorares/react-x11/compare/v2.55.1...v2.55.2) (2026-10-26)


### Performance Improvements

* **cocoa:** a variable face's font at its axis values is made once, and kept per handle as a featured one is ([#1015](https://github.com/sidorares/react-x11/issues/1015)) ([807b0ac](https://github.com/sidorares/react-x11/commit/807b0ac417c47e722b93a1eabb774d9460bf19a6))

## [2.55.1](https://github.com/sidorares/react-x11/compare/v2.55.0...v2.55.1) (2026-10-25)


### Performance Improvements

* **cocoa:** a pane per child of a &lt;glarea&gt;, as on X11 ([#1011](https://github.com/sidorares/react-x11/issues/1011)) ([e9d55fd](https://github.com/sidorares/react-x11/commit/e9d55fda5c9e88d5b4f1e0a992d0a185b11cb0e4))

## [2.55.0](https://github.com/sidorares/react-x11/compare/v2.54.0...v2.55.0) (2026-10-24)


### Features

* **select:** whether the menu is down is told through onOpenChange, and held by an owner through open ([#1010](https://github.com/sidorares/react-x11/issues/1010)) ([6817199](https://github.com/sidorares/react-x11/commit/681719925353d2f600f9e6789b940eac352d0a66))
* **textinput:** a field's selection is read and set from outside, through the DOM's selectionStart, selectionEnd, selectionDirection, setSelectionRange() and select() ([#1006](https://github.com/sidorares/react-x11/issues/1006)) ([cfcfa07](https://github.com/sidorares/react-x11/commit/cfcfa07aaaf67a7bc01dc6237441892fea97eed6))


### Bug Fixes

* **cocoa:** a &lt;glarea&gt; frame draws only into a buffer the render server has let go of, so a GL scene settling after a zoom is not shown as its clear colour for a frame ([#1008](https://github.com/sidorares/react-x11/issues/1008)) ([5ad767f](https://github.com/sidorares/react-x11/commit/5ad767f5cbf17b86e7de3d0aa5341ab0d080806c))
* **frame:** a right-click menu in a pane opens at the pointer, and the edit menu no longer scrolls a document to its top ([#1009](https://github.com/sidorares/react-x11/issues/1009)) ([6c297fb](https://github.com/sidorares/react-x11/commit/6c297fb3a5fddd745a439817feb16a78196e8479))

## [2.54.0](https://github.com/sidorares/react-x11/compare/v2.53.0...v2.54.0) (2026-10-23)


### Features

* **image:** decodeImageBytes takes { offThread }, and under Node decodes on a worker thread for a caller that waits anyway ([#1004](https://github.com/sidorares/react-x11/issues/1004)) ([1a7b43e](https://github.com/sidorares/react-x11/commit/1a7b43e82ba2dd416edc0befc7705944a466fb62))

## [2.53.0](https://github.com/sidorares/react-x11/compare/v2.52.0...v2.53.0) (2026-10-22)


### Features

* **video:** a &lt;video frames&gt; frame is converted on the GPU on Linux, by a shader on Wayland and through an Xv port on X11, where every one was converted in JavaScript ([#1003](https://github.com/sidorares/react-x11/issues/1003)) ([f95b317](https://github.com/sidorares/react-x11/commit/f95b317d3c4384dfe042e66e4571fdb6d004ecb6))


### Bug Fixes

* **menu:** a ContextMenu wrapper is no longer a nameless Tab stop ([#1001](https://github.com/sidorares/react-x11/issues/1001)) ([0b8e084](https://github.com/sidorares/react-x11/commit/0b8e0844c141c04658cb2561cdfe94fcc47182b9))

## [2.52.0](https://github.com/sidorares/react-x11/compare/v2.51.1...v2.52.0) (2026-10-22)


### Features

* **cli:** react-x11 create, and npm create react-x11 as its alias ([#993](https://github.com/sidorares/react-x11/issues/993)) ([36b22d2](https://github.com/sidorares/react-x11/commit/36b22d2550671a063127cff2dc4fce4586bb3d90))
* **cli:** react-x11 help lists every REACT_X11_* variable the renderer reads, grouped, with what each does ([#986](https://github.com/sidorares/react-x11/issues/986)) ([4236e70](https://github.com/sidorares/react-x11/commit/4236e704f04cb21152f3321c6a6c5009e05d0c42))
* **create:** new apps come with AGENTS.md and DESIGN.md, and the package ships its docs ([#997](https://github.com/sidorares/react-x11/issues/997)) ([ead1379](https://github.com/sidorares/react-x11/commit/ead13796c753c4e6667741a61f026b2c719be59a))
* **wayland:** read desktop interaction settings from the settings portal ([#994](https://github.com/sidorares/react-x11/issues/994)) ([8402e7c](https://github.com/sidorares/react-x11/commit/8402e7c55847400480b2e241b1e12f6334dbca8d))
* **wayland:** the 2d context fills with patterns — an image or a surface, repeated along either axis, through any transform ([#991](https://github.com/sidorares/react-x11/issues/991)) ([e03b299](https://github.com/sidorares/react-x11/commit/e03b2999fe0eceb685ac20b8a102b7d5c060fcdf))
* **wayland:** useKeyboardState() from the seat — locks, group and layouts ([#995](https://github.com/sidorares/react-x11/issues/995)) ([2989aa4](https://github.com/sidorares/react-x11/commit/2989aa4a0795dbc9ac6e799c23f5e4b72df95411))


### Bug Fixes

* **bus:** the connection keeps an 'error' listener through the name-ready round trip, so an error there no longer crashes the app ([#990](https://github.com/sidorares/react-x11/issues/990)) ([2844f56](https://github.com/sidorares/react-x11/commit/2844f5623a54a3e88f836b15b3d7c575c6b1c2f2))
* **examples:** the icon wall follows the theme, so it is visible on a dark desktop ([#985](https://github.com/sidorares/react-x11/issues/985)) ([50544bf](https://github.com/sidorares/react-x11/commit/50544bfd199c920fb0f8ba14132526ee54e80d18))
* **examples:** the settings window's close button closes it, and asks first when something is unsaved ([#987](https://github.com/sidorares/react-x11/issues/987)) ([fa1ebc3](https://github.com/sidorares/react-x11/commit/fa1ebc35e554032acdf3e34ef3a8ffc3791fdde9))
* **examples:** the showcase opens one window, not six ([#984](https://github.com/sidorares/react-x11/issues/984)) ([1c654d6](https://github.com/sidorares/react-x11/commit/1c654d6917c24cc11972596fdcc63d32dc7979c4))
* **test:** the integration tests no longer follow the desktop, so a dark one does not fail the textinput test ([#982](https://github.com/sidorares/react-x11/issues/982)) ([a49a889](https://github.com/sidorares/react-x11/commit/a49a889c90571dc68ad46178c923e8fa659f189c))
* **wayland:** a small surface that changes size inside the same buffers keeps them, instead of importing one with no descriptor and dying ([#989](https://github.com/sidorares/react-x11/issues/989)) ([aa484cb](https://github.com/sidorares/react-x11/commit/aa484cb14efc72dced81e19d1812e025f992b70d))
* **wayland:** parent portal dialogs through xdg-foreign, not a fake x11: handle ([#996](https://github.com/sidorares/react-x11/issues/996)) ([8328f30](https://github.com/sidorares/react-x11/commit/8328f3028b61fd39875aaf50c2eaf82055062ca8))
* **wayland:** pasting what another application copied works, where every read of the clipboard threw ([#992](https://github.com/sidorares/react-x11/issues/992)) ([87e5f11](https://github.com/sidorares/react-x11/commit/87e5f11013ea22dc20ce7a8044aa5adf601a7886))

## [2.51.1](https://github.com/sidorares/react-x11/compare/v2.51.0...v2.51.1) (2026-10-21)


### Bug Fixes

* **cocoa:** native &lt;Switch&gt; and &lt;Slider&gt; draw under the macOS 26 design, on @windowkit/appkit 0.30.1 ([#979](https://github.com/sidorares/react-x11/issues/979)) ([dd8cac0](https://github.com/sidorares/react-x11/commit/dd8cac022a44087d4edbc1aa58520213541227a1))

## [2.51.0](https://github.com/sidorares/react-x11/compare/v2.50.0...v2.51.0) (2026-10-20)


### Features

* **cli:** react-x11 dev turns on click-to-component and connects to React DevTools by default ([#975](https://github.com/sidorares/react-x11/issues/975)) ([b523cfb](https://github.com/sidorares/react-x11/commit/b523cfbe6a369b95cff30964cc26a83c84f2803e))
* **cocoa:** useWindowState, onStatesChange and &lt;window fullscreen&gt; follow the green button, the zoom and the Dock ([#978](https://github.com/sidorares/react-x11/issues/978)) ([5b497e1](https://github.com/sidorares/react-x11/commit/5b497e1dc9aa806eb47754089929b26ebdf33771))


### Bug Fixes

* **layout:** a subtree React hides is not walked either, so a scroll pane under a hidden &lt;Activity&gt; keeps its offset and cannot throw ([#974](https://github.com/sidorares/react-x11/issues/974)) ([f7a90b4](https://github.com/sidorares/react-x11/commit/f7a90b4a287b544b84b748686751a104d0be2637))
* **website:** the playground loads again, where importing react-x11 threw on a page's process before any demo ran ([#977](https://github.com/sidorares/react-x11/issues/977)) ([584f432](https://github.com/sidorares/react-x11/commit/584f4325803bfa9ab283beabb5b50c2a9b5e0636))

## [2.50.0](https://github.com/sidorares/react-x11/compare/v2.49.0...v2.50.0) (2026-10-20)


### Features

* **styles:** CSS's shorthands are read the way CSS reads them, and a length is the number it names however it is written ([#967](https://github.com/sidorares/react-x11/issues/967)) ([2e8425d](https://github.com/sidorares/react-x11/commit/2e8425d556896c5b2df1a1afc66eedb51cb835ef))
* **styles:** currentColor is the node's ink wherever a colour is written, and a line with no colour is drawn in it ([#973](https://github.com/sidorares/react-x11/issues/973)) ([fcb3c45](https://github.com/sidorares/react-x11/commit/fcb3c45dd8d97a39b185a6b03e467922b3dcaf69))
* **styles:** em, rem, the viewport units and calc resolve for the node they are written on, and again when what they are relative to moves ([#971](https://github.com/sidorares/react-x11/issues/971)) ([8dc788b](https://github.com/sidorares/react-x11/commit/8dc788b05ce477da896116fe264e7a5e305fb38c))


### Bug Fixes

* **cocoa:** under Bun, a CommonJS entry moves onto a worker as it requires react-x11, where it never moved, and an entry that awaits its import of react-x11 keeps the main thread, where it moved and ran twice ([#972](https://github.com/sidorares/react-x11/issues/972)) ([13ea33b](https://github.com/sidorares/react-x11/commit/13ea33b2527fdc09ae91ed59ff1c1866b3521b53))
* **refresh:** a stack through a hot module points at the source's own line, babel's map shifted past the prelude and hot-module-replacement 4.0.2 composing it ([#965](https://github.com/sidorares/react-x11/issues/965)) ([b5daf8a](https://github.com/sidorares/react-x11/commit/b5daf8a606ffe55f9a59c8852956e46ccc9be140))
* **styles:** a $token in a layout property reaches the layout, where it used to stop at the paint ([#968](https://github.com/sidorares/react-x11/issues/968)) ([3dacb50](https://github.com/sidorares/react-x11/commit/3dacb5029746e5cc1b8c97499f2b725602404816))


### Performance Improvements

* **floors:** an absolute box its content sizes, hung under a row, holds a change inside it in, so a &lt;Table&gt;'s scroll count measures the pill alone and costs 0.6 ms of a frame where it measured the whole table in 8 ([#969](https://github.com/sidorares/react-x11/issues/969)) ([f696549](https://github.com/sidorares/react-x11/commit/f696549e3254aa28a2c00367803f6eda6a3f05f4))

## [2.49.0](https://github.com/sidorares/react-x11/compare/v2.48.0...v2.49.0) (2026-10-19)


### Features

* react-x11 dev &lt;file&gt; runs an app with hot reload and nothing to set up, mounting its default export, in a window of its own while the tree renders none ([#964](https://github.com/sidorares/react-x11/issues/964)) ([c221861](https://github.com/sidorares/react-x11/commit/c221861816d738d287b968b7f2c9b2ed915bb9da))


### Bug Fixes

* **cocoa:** a &lt;Frame&gt; pane launches with the prohibited activation policy, so it is no node tile in the Dock beside its host, where every tab of a browser was one ([#962](https://github.com/sidorares/react-x11/issues/962)) ([bdc41fe](https://github.com/sidorares/react-x11/commit/bdc41fe651b02c34d154c9e590b6c6b21610b19e))

## [2.48.0](https://github.com/sidorares/react-x11/compare/v2.47.5...v2.48.0) (2026-10-19)


### Features

* **cocoa:** REACT_X11_COCOA_PANE_STRETCH, or cocoa.paneStretch, says when a &lt;Frame&gt; pane's last frame is stretched while a resize waits on the next, apart from resizeWait ([#961](https://github.com/sidorares/react-x11/issues/961)) ([cc6ad7b](https://github.com/sidorares/react-x11/commit/cc6ad7bbb6f7d0639507f021a089d514e30ce050))


### Bug Fixes

* **cocoa:** a drag from an app on its worker hands AppKit every value as it begins, where dragSpec always passed a provide callback the bridge refuses off the main thread, and every drag on a Mac threw from beginDrag ([#959](https://github.com/sidorares/react-x11/issues/959)) ([5395eac](https://github.com/sidorares/react-x11/commit/5395eac43a71267f6d499f459b0ca4bc6164beb1))

## [2.47.5](https://github.com/sidorares/react-x11/compare/v2.47.4...v2.47.5) (2026-10-13)


### Bug Fixes

* a column whose blocks a spine cannot sum (a negative margin, a gap or margin that is not a length, nothing in flow) is measured as the spine's root and keeps its floor, where the empty sum took the floor off it and every column above it ([#954](https://github.com/sidorares/react-x11/issues/954)) ([#955](https://github.com/sidorares/react-x11/issues/955)) ([9135e5a](https://github.com/sidorares/react-x11/commit/9135e5a4449d037421f124388c7aefff65be15bc))

## [2.47.4](https://github.com/sidorares/react-x11/compare/v2.47.3...v2.47.4) (2026-10-12)


### Bug Fixes

* a click is counted from its event's own time, where detail was measured with Date.now() when the handler ran, so a slow render after the first click of a pair lost the double click ([#936](https://github.com/sidorares/react-x11/issues/936)) ([#945](https://github.com/sidorares/react-x11/issues/945)) ([da1b105](https://github.com/sidorares/react-x11/commit/da1b105ffa09d7749b8435ce435223ef7340cbc5))
* a ContextMenu opens with the items of the render the right-click caused, where it decided to open and sized itself from the previous render's, so a first right-click on a Table row whose menu was empty until then opened nothing ([#934](https://github.com/sidorares/react-x11/issues/934)) ([#947](https://github.com/sidorares/react-x11/issues/947)) ([f7b362f](https://github.com/sidorares/react-x11/commit/f7b362fc07d7d7eb292dd1fbdb1f6a3a4d89cf1b))
* a Dialog is as tall as its content, centred over its owner at that size and capped at the monitor, with the body scrolling and the actions row pinned, where it was 170 pixels whatever it held and the content past that, the actions row first, was cut off at the bottom edge ([#940](https://github.com/sidorares/react-x11/issues/940)) ([#949](https://github.com/sidorares/react-x11/issues/949)) ([f85473d](https://github.com/sidorares/react-x11/commit/f85473dddbeda7a8b689ca345ec379de6db513cf))
* **cocoa:** a tray's menu reaches AppKit only when its items change, so a title that ticks every second leaves the NSMenu alone, where every useTray update rebuilt it and the mount sent it twice ([#939](https://github.com/sidorares/react-x11/issues/939)) ([#950](https://github.com/sidorares/react-x11/issues/950)) ([b59140e](https://github.com/sidorares/react-x11/commit/b59140e9a7905c95b0e85a75e445103cdbfa7d9c))
* **cocoa:** useClipboard() reads the whole pasteboard — targets() lists its types, org.nspasteboard.ConcealedType included, read() returns an image or Finder's files, and watch() fires on each change by polling the change count while watched, where the shim was text-only and watch() never fired, so the edit menu's Paste row never followed the pasteboard ([#937](https://github.com/sidorares/react-x11/issues/937)) ([#952](https://github.com/sidorares/react-x11/issues/952)) ([aa44a79](https://github.com/sidorares/react-x11/commit/aa44a79151455f7d963859214055136494c9dd97))
* **cocoa:** useIdle reports an empty desk on macOS, from the bridge's lastInputMs where it has one and ioreg's HIDIdleTime where it does not, where no rung reached the system idle time and the hook stayed false ([#938](https://github.com/sidorares/react-x11/issues/938)) ([#951](https://github.com/sidorares/react-x11/issues/951)) ([6e23927](https://github.com/sidorares/react-x11/commit/6e23927e82ac2eb36b761259f6b0fc3b3c01e149))
* Ctrl, Alt and Super+Return reach the app's shortcuts, where a focused &lt;textinput&gt; submitted on them and a focusable onClick box activated on them, so a modified-Return menu shortcut never fired while either had focus ([#935](https://github.com/sidorares/react-x11/issues/935)) ([#946](https://github.com/sidorares/react-x11/issues/946)) ([72b6f96](https://github.com/sidorares/react-x11/commit/72b6f969107188200494495356fd713f1f506894))
* **types:** TabItem.content accepts a function, as the runtime and docs do, where the type allowed only a ReactNode and a lazy tab failed to typecheck ([#941](https://github.com/sidorares/react-x11/issues/941)) ([#948](https://github.com/sidorares/react-x11/issues/948)) ([fc1d62b](https://github.com/sidorares/react-x11/commit/fc1d62bf32cf576af9be98bb9fce824c99841ff7))

## [2.47.3](https://github.com/sidorares/react-x11/compare/v2.47.2...v2.47.3) (2026-10-11)


### Bug Fixes

* an 'auto'-sized window lays out a re-fit once, at the size it asked for, where on X11 the frame between the request and its echo drew the new content wrapped and clipped at the old size, and its height floors then sent a second request one line too tall ([#929](https://github.com/sidorares/react-x11/issues/929)) ([#932](https://github.com/sidorares/react-x11/issues/932)) ([e84c140](https://github.com/sidorares/react-x11/commit/e84c14004cf37b8ff084e0c1190ac30d4ad5e044))

## [2.47.2](https://github.com/sidorares/react-x11/compare/v2.47.1...v2.47.2) (2026-10-11)


### Bug Fixes

* an 'auto'-sized window keeps tracking its content through a move whose echo carries the old size, where a popup that moved while it re-fit read that echo as the user taking the size over and froze for good ([#929](https://github.com/sidorares/react-x11/issues/929)) ([#930](https://github.com/sidorares/react-x11/issues/930)) ([c9753cb](https://github.com/sidorares/react-x11/commit/c9753cbcb45df31d56fc10b49338d213daa8f399))

## [2.47.1](https://github.com/sidorares/react-x11/compare/v2.47.0...v2.47.1) (2026-10-09)


### Bug Fixes

* **deps:** @windowkit/appkit ^0.28.0, so a radial gradient is drawn on a Mac and clipboard.write() copies an image there, where 2.47.0's range admitted no bridge with ctxFillRadialGradient or pasteboardWrite ([#928](https://github.com/sidorares/react-x11/issues/928)) ([5dd261c](https://github.com/sidorares/react-x11/commit/5dd261cd0f135075e8be5568391a49339b0c2820))


### Performance Improvements

* **wayland:** a window whose viewport shows part of its buffer keeps its buffers through a resize that fits them, where every step of a dragged edge made the swapchain's buffers again and imported each into the compositor ([#896](https://github.com/sidorares/react-x11/issues/896)) ([de5e4c7](https://github.com/sidorares/react-x11/commit/de5e4c728c12c3fae5c923d354facaf396746684))

## [2.47.0](https://github.com/sidorares/react-x11/compare/v2.46.0...v2.47.0) (2026-10-08)


### Features

* **cocoa:** createRadialGradient draws canvas's two-circle gradient through @windowkit/appkit's ctxFillRadialGradient, where every radial gradient a page drew on macOS came out flat, and filter takes blur(), which drawImage applies by blurring its source at a scale the blur is a few pixels across ([#926](https://github.com/sidorares/react-x11/issues/926)) ([4d03b1f](https://github.com/sidorares/react-x11/commit/4d03b1f926b2034479e3e5451afe0962d620c4b4))
* **frame:** a pane that stops answering for watchdog ms, 15 seconds by default, fails with phase unresponsive and is ended, so fallback can offer to start it again, where a pane whose event loop wedged stayed running and said nothing ([#924](https://github.com/sidorares/react-x11/issues/924)) ([c9a6646](https://github.com/sidorares/react-x11/commit/c9a6646b64d56ef380dec05735303475bd6a360c))

## [2.46.0](https://github.com/sidorares/react-x11/compare/v2.45.3...v2.46.0) (2026-10-07)


### Features

* **frame:** &lt;Frame execArgv env&gt; start a pane's process with flags and an environment of its own over what it inherits, so --max-old-space-size bounds a pane's heap, and react-x11/frame/child is on the exports map for a transport that forks the pane its own way ([#923](https://github.com/sidorares/react-x11/issues/923)) ([a95a927](https://github.com/sidorares/react-x11/commit/a95a927b25f8af496e030df19c11a81a8ed3f8c0))


### Bug Fixes

* **cocoa:** an ES module entry on Node 20 and 22 moves onto a worker as react-x11 is imported, where it kept the main thread, and an entry that awaits its import of react-x11 no longer runs twice on Node 24 and later ([#921](https://github.com/sidorares/react-x11/issues/921)) ([d15509c](https://github.com/sidorares/react-x11/commit/d15509c9ebe21dc775a6737e72e7f45495373da7))

## [2.45.3](https://github.com/sidorares/react-x11/compare/v2.45.2...v2.45.3) (2026-10-07)


### Bug Fixes

* **cocoa:** a worker that stops before reaching its import of react-x11 prints why and ends the process with its code, where the process waited for ever with nothing printed ([#916](https://github.com/sidorares/react-x11/issues/916)) ([579128f](https://github.com/sidorares/react-x11/commit/579128ff97b69d29f67507f0e4670e2ffc9ed23d))
* **frame:** a pane is laid out at the scale of the host window it is shown in, so a page forked after the desk went to a 1x mirror set is drawn at the size of the tabs beside it, where it came out half size inside a host still at 2x ([#917](https://github.com/sidorares/react-x11/issues/917)) ([25daaaf](https://github.com/sidorares/react-x11/commit/25daaaf334513fdc166d49e1e4d0d94ce523fadd))
* **frame:** Tab goes through a pane as through any subtree, into it at its first stop or its last and back out to the host past the other end, where the host sent Tab on and cycled its own focus as well, so Tab went between one of the pane's stops and one of the host's, and on X11 never left the pane ([#920](https://github.com/sidorares/react-x11/issues/920)) ([1e0abe0](https://github.com/sidorares/react-x11/commit/1e0abe0a1d264cb7d5c929791a3aafe642a2f27a))
* **testing:** act dispatches the pointer move a window holds for its next frame, so the second of two hovers in a row is in the tree when userEvent.hover resolves ([#914](https://github.com/sidorares/react-x11/issues/914)) ([f9efd3a](https://github.com/sidorares/react-x11/commit/f9efd3a613f68256d7f949847826585d38e5f13e))
* **win32:** a pane is laid out at the scale of the host window it is shown in, so a page forked after the display's scaling changed is drawn at the size of everything beside it, where it came out at the scale its own process read ([#918](https://github.com/sidorares/react-x11/issues/918)) ([4eec5d4](https://github.com/sidorares/react-x11/commit/4eec5d4288fc4d6b4fca62777ee3ca0ba41a11cd))

## [2.45.2](https://github.com/sidorares/react-x11/compare/v2.45.1...v2.45.2) (2026-10-06)


### Bug Fixes

* **testing:** a pointer event at a node with no rect says why, and only a node no frame has laid out yet is told to await act, where one laid out at 0×0, hidden or unmounted was told the same ([#908](https://github.com/sidorares/react-x11/issues/908)) ([2310e66](https://github.com/sidorares/react-x11/commit/2310e6664c8dbba2b64c04a4acc3ace02009a677))
* **testing:** a pointer event at an unmounted or hidden node throws whatever rect it kept, where it landed on whatever is at that rect now, and mouseUp and mouseLeave aim at nothing ([#911](https://github.com/sidorares/react-x11/issues/911)) ([2ecd40f](https://github.com/sidorares/react-x11/commit/2ecd40faafc5e116eb9484d117349a081ac6655b))
* **testing:** settle resolves on a connection that has gone, so act, waitFor and cleanup no longer reject after app.close or hang after the server drops the client ([#909](https://github.com/sidorares/react-x11/issues/909)) ([ebcc52b](https://github.com/sidorares/react-x11/commit/ebcc52b4c89ac1f2852fcd659336b1650c877591))

## [2.45.1](https://github.com/sidorares/react-x11/compare/v2.45.0...v2.45.1) (2026-10-06)


### Bug Fixes

* **glarea:** a surface follows the subtree that holds it off the screen, and the cocoa layer gains the unmap its map never had ([#905](https://github.com/sidorares/react-x11/issues/905)) ([397e4ed](https://github.com/sidorares/react-x11/commit/397e4ed178e99c105a770466dfbf7265cecf893e))
* **testing:** waitFor and findBy* run the frame after the attempt that passes, so a node they resolve with has its rect and a click on it lands, where one that arrived between two attempts could throw "has no laid-out rect yet" ([#906](https://github.com/sidorares/react-x11/issues/906)) ([9d159de](https://github.com/sidorares/react-x11/commit/9d159dedc1f8d60888df7e834cd5118fe600967f))

## [2.45.0](https://github.com/sidorares/react-x11/compare/v2.44.1...v2.45.0) (2026-10-05)


### Features

* **frame:** a pane hears that the window it is in is being resized live, so its content floors wait for the drag to end and an element can put off what it would rather do once the drag is over ([#901](https://github.com/sidorares/react-x11/issues/901)) ([39986f6](https://github.com/sidorares/react-x11/commit/39986f6d948d7022e19427455326a9caf5f5e660))
* **scroll:** an element whose content moved under its scroll pane's viewport has the pane's offsets follow it in the same layout pass, so what the viewport showed stays where it is on screen ([#900](https://github.com/sidorares/react-x11/issues/900)) ([dc0692b](https://github.com/sidorares/react-x11/commit/dc0692b70a965ce8d8b551f88d9f427b5ddaad92))


### Performance Improvements

* **floors:** a floor of 0 is no height of a box's own to the width pass, so a page in a scroller under boxes that name one is not set a word to a line each time the tree is measured, and a drag of Wikipedia's X Window System article in the browser example shows 26 frames a second where it showed 14 ([#902](https://github.com/sidorares/react-x11/issues/902)) ([fa0c39b](https://github.com/sidorares/react-x11/commit/fa0c39b89ffd1d73370637dcb56ae558f3e302d4))

## [2.44.1](https://github.com/sidorares/react-x11/compare/v2.44.0...v2.44.1) (2026-10-05)


### Bug Fixes

* **cocoa:** a pane that falls behind its resizes has its last frame stretched across only, and down it stays at its size, so a window dragged taller shows the page as it is with a strip under it, where it showed the page drawn too tall until the next frame ([#898](https://github.com/sidorares/react-x11/issues/898)) ([863c55f](https://github.com/sidorares/react-x11/commit/863c55f4c2c46537066519c5d656148b0a168328))
* **deps:** @windowkit/appkit ^0.27.0, so a pane that keeps up with its resizes has its last frame shown at its size on a Mac, where 2.42.0's range admitted no bridge that reads contentsRect and contentsCenter and the frame was stretched at every step of a drag ([#897](https://github.com/sidorares/react-x11/issues/897)) ([07ec31a](https://github.com/sidorares/react-x11/commit/07ec31aa39a1ca3c11e992a7f661512040d3c56c))
* **wayland:** a 2d context frees the two shaders its program is linked from and the textures it makes for gradients and images, where each stayed in the driver — a texture a paint where gradients are made as the page paints ([#893](https://github.com/sidorares/react-x11/issues/893)) ([d958e8c](https://github.com/sidorares/react-x11/commit/d958e8c5266c44b416c6138d9286cb1ed58b1fa3))


### Performance Improvements

* **cocoa:** a pane makes each buffer of its ring the first time a frame takes it, so a frame of a drag makes and clears one IOSurface where it made and cleared three, and a frame of Zen Garden 101's drag in the browser example takes 9 ms on a Mac where it took 12 ([#899](https://github.com/sidorares/react-x11/issues/899)) ([2ad4073](https://github.com/sidorares/react-x11/commit/2ad4073b8efc49d3e1d5fc274b61d857d22ef85e))
* **wayland:** the 2d contexts on one device share the program, its vertex buffer and the glyph atlas, and a glyph is looked up by number and drawn without garbage, so an offscreen surface costs 0.7 ms where it cost 6.6 and a frame of text a third of what it did ([#895](https://github.com/sidorares/react-x11/issues/895)) ([92eb954](https://github.com/sidorares/react-x11/commit/92eb954a70f0503c7c1f8643f8a7c6fcbba63f1e))

## [2.44.0](https://github.com/sidorares/react-x11/compare/v2.43.0...v2.44.0) (2026-10-05)


### Features

* **cocoa:** clipboard.write() puts every flavour on the pasteboard, so an image can be copied on macOS ([#892](https://github.com/sidorares/react-x11/issues/892)) ([94952ec](https://github.com/sidorares/react-x11/commit/94952ec25a36f49dad1a7486d4ca8a180f276e9c))


### Performance Improvements

* **deps:** ntk ^8.23.2, so a path clip's coverage is rasterized in the process and its mask kept across restores, where glamor read a pixmap back from the GPU for every clip, and rows cut to rounded rectangles cost Xwayland 1.2 ms a frame where they cost 53 ([#890](https://github.com/sidorares/react-x11/issues/890)) ([ce884ea](https://github.com/sidorares/react-x11/commit/ce884ea9fbd661cb4faf16455d29915dd5142107))

## [2.43.0](https://github.com/sidorares/react-x11/compare/v2.42.0...v2.43.0) (2026-10-05)


### Features

* **wayland:** drawImageProjected draws an image through a 3x3 projection in one quad, its texture coordinates interpolated in perspective on the GPU, so a plane turned out of the page is one draw where it was hundreds of clipped tiles ([#888](https://github.com/sidorares/react-x11/issues/888)) ([4353202](https://github.com/sidorares/react-x11/commit/4353202e39d3a02076386702ea8fbaf96a1e0931))


### Bug Fixes

* **wayland:** a surface destroyed straight after it is drawn is drawn as it was, where the draw still in the window's batch sampled its deleted texture and drew an opaque black box ([#887](https://github.com/sidorares/react-x11/issues/887)) ([f9c7c72](https://github.com/sidorares/react-x11/commit/f9c7c72af2209f9ee5cded2e03aa44e2b3e91ef8))

## [2.42.0](https://github.com/sidorares/react-x11/compare/v2.41.1...v2.42.0) (2026-10-04)


### Features

* **cocoa:** a sprite may be its shadows alone, CSS's outer box-shadows the render server draws and animates on the GPU, so an element hands a glow it would blur a pixel at a time to Core Animation ([#883](https://github.com/sidorares/react-x11/issues/883)) ([a421eba](https://github.com/sidorares/react-x11/commit/a421eba9827e5a9856920728a9f7404c45c2ccb7))


### Bug Fixes

* **cocoa:** a pane's last frame shown while its window grows has its last column and row carried over what it does not cover yet, where the `<Frame>`'s background showed through, a dark band down the page's right edge at every step of a fast drag ([#882](https://github.com/sidorares/react-x11/issues/882)) ([86a919a](https://github.com/sidorares/react-x11/commit/86a919a08d5ee0c3e618234b4d543c3486654e0e))

## [2.41.1](https://github.com/sidorares/react-x11/compare/v2.41.0...v2.41.1) (2026-10-04)


### Bug Fixes

* **cocoa:** a pane whose frames keep up stays anchored through a fast drag, where the sizes it was never sent counted as late and its layer was stretched at every step of the drag and anchored again at every frame ([#881](https://github.com/sidorares/react-x11/issues/881)) ([e9b591c](https://github.com/sidorares/react-x11/commit/e9b591c8f838f3fc93486b35df721063b4e01291))
* **deps:** ntk ^8.23.0, so an empty &lt;textarea&gt; under direction: 'rtl' has its caret at the right edge of its box, where ntk set an empty line left-to-right whatever the direction ([#873](https://github.com/sidorares/react-x11/issues/873)) ([5a7ad11](https://github.com/sidorares/react-x11/commit/5a7ad11d52cf426716e23249a72087c2caf2ed13))
* **win32:** @windowkit/win32 ^0.0.9, the bridge with a cursor, GDI face names, font widths, letter spacing, OpenType features, x-heights and DirectWrite's justification ([#879](https://github.com/sidorares/react-x11/issues/879)) ([fee5eb8](https://github.com/sidorares/react-x11/commit/fee5eb8d25ccf1bc35438a2249a985d7f230180e))


### Performance Improvements

* **win32:** a justified paragraph is justified by DirectWrite, a capped one laid out once and only as far as its cap, and a layout's min-content width asked for when it is read — Zen Garden 001's resize frames from 59.7ms to 15.3ms at the median, 005's from 99.5ms to 58.6ms ([#878](https://github.com/sidorares/react-x11/issues/878)) ([54901e9](https://github.com/sidorares/react-x11/commit/54901e92eae62d0a90166721db2a6928fc03e8f1))

## [2.41.0](https://github.com/sidorares/react-x11/compare/v2.40.0...v2.41.0) (2026-10-04)


### Features

* **cocoa:** the text controls edit with the Mac's keys — ⌥ by word, ⌘ to the ends of the line and the value, ⌃A, ⌃E, ⌃K and ⌃Y — and ⌥ types what the layout puts on a key, so ⌥S is ß and a German keyboard has its @ ([#872](https://github.com/sidorares/react-x11/issues/872)) ([670e209](https://github.com/sidorares/react-x11/commit/670e209ffb117e9a139fba71a062e1a2465145db))


### Bug Fixes

* **cocoa:** a pane draws only into a buffer the host is done with and the WindowServer has let go of, and waits for the host's answer when there is none, so a page in a &lt;Frame&gt; that repaints while the host is busy is not shown half drawn, where a host two presents behind had the pane draw into the frame on glass or into one the host had yet to look up ([#877](https://github.com/sidorares/react-x11/issues/877)) ([f6a062f](https://github.com/sidorares/react-x11/commit/f6a062f82970cd79dee161cba91170bcafce2fa7))
* **cocoa:** a pane keeps a buffer it retired until the host has looked up the present that named it, so a page resized in a &lt;Frame&gt; does not flash its next frame half drawn, or another tab's page, where the host found whichever surface the IOSurface id had gone to ([#870](https://github.com/sidorares/react-x11/issues/870)) ([ae956b0](https://github.com/sidorares/react-x11/commit/ae956b02e788fb35e4cb0d77383dae26966ffaf1))
* **cocoa:** the host keeps a video buffer it retired until the pane has looked up the frame that named it, so a &lt;video&gt; in a &lt;Frame&gt; whose picture changes size is not copied out of the next ring's unwritten buffer, or another process's surface, where the pane found whichever surface the IOSurface id had gone to ([#875](https://github.com/sidorares/react-x11/issues/875)) ([0312ec9](https://github.com/sidorares/react-x11/commit/0312ec9dbc8b4c6d86e48747e0f72fc28e29ebb1))
* **deps:** @windowkit/appkit ^0.25.0, so a pane that keeps up with its resizes has its last frame anchored at the top left on a Mac, where 2.40.0's range admitted no bridge that reads contentsGravity and the frame was still stretched ([#868](https://github.com/sidorares/react-x11/issues/868)) ([11a1b18](https://github.com/sidorares/react-x11/commit/11a1b1858205d04b7312a1fd9e73520fb388867a))
* **frame:** a pane is sent the newest rect, one at a time, once it says it has painted the last — where a drag's sizes queued behind a slow page's frames and the pane laid out and painted every one, seconds after the edge stopped ([#876](https://github.com/sidorares/react-x11/issues/876)) ([ee25403](https://github.com/sidorares/react-x11/commit/ee25403362bb3916fc6d4bd631eadff060133b96))
* **textarea:** a value that ends in a line break has the empty line after it, so Return at the end puts the caret on a line of its own on every backend ([#871](https://github.com/sidorares/react-x11/issues/871)) ([2ad3090](https://github.com/sidorares/react-x11/commit/2ad3090d36c91e7ab4e8fd326ae45d68358c221c))
* **win32:** the Windows text engine answers ntk's layout contract, and reaches the faces Chrome reaches by name ([#874](https://github.com/sidorares/react-x11/issues/874)) ([9886792](https://github.com/sidorares/react-x11/commit/9886792ccabd7dcf71afbe4ff2cc7f941cbc90d6))

## [2.40.0](https://github.com/sidorares/react-x11/compare/v2.39.0...v2.40.0) (2026-10-04)


### Features

* **backend:** filter on the native context, the colour functions of a CSS filter list applied to everything drawn after it, so &lt;Html&gt; filters an element's group in the paint that draws it on macOS, where it read the group back and drew it a round trip late ([#866](https://github.com/sidorares/react-x11/issues/866)) ([6bee15e](https://github.com/sidorares/react-x11/commit/6bee15e0469577550de9706bba3bbce873dedb83))
* **cocoa:** ⌘ is the primary modifier — the text controls, the edit menu and accelerators answer and print ⌘, and a menu the macOS menu bar has taken runs each item once ([#863](https://github.com/sidorares/react-x11/issues/863)) ([85370a1](https://github.com/sidorares/react-x11/commit/85370a1ee5a2bad432cca1abf11c307bf33b4f82))
* **cocoa:** a pane that keeps up with its resizes has its last frame anchored at the top left while the next comes, where Core Animation stretched it to the new size, so a page dragged wider in a &lt;Frame&gt; is not drawn scaled and then drawn back ([#867](https://github.com/sidorares/react-x11/issues/867)) ([d384145](https://github.com/sidorares/react-x11/commit/d384145a4e61995ba2a4ac15ccc694b15e41b094))
* **cocoa:** imageSmoothingEnabled and imageSmoothingQuality on the native context, over @windowkit/appkit's ctxSetImageSmoothing, so a surface drawn a tile at a time through a perspective at 'low' costs each tile its own pixels where it cost the whole surface ([#861](https://github.com/sidorares/react-x11/issues/861)) ([6f7b479](https://github.com/sidorares/react-x11/commit/6f7b47908d91c6643498766e1d97b0f75a6b383f))


### Bug Fixes

* **backend:** clip(rule) and clip(path, rule) hand the fill rule to the macOS and Windows bridges as fill does, where clip took one argument and cut every clip nonzero ([#864](https://github.com/sidorares/react-x11/issues/864)) ([351ae17](https://github.com/sidorares/react-x11/commit/351ae17220cd33c989b6b13c817c2bc713b55903))
* **deps:** @windowkit/appkit ^0.24.0 and @windowkit/win32 ^0.0.7, so a clip the context hands evenodd is cut evenodd on macOS and Windows, and the smoothing a perspective's tiles ask for reaches a Mac, where the ranges admitted neither bridge's verb ([#865](https://github.com/sidorares/react-x11/issues/865)) ([ca66391](https://github.com/sidorares/react-x11/commit/ca66391210a6b776ac4ce5bc7e7dc181cc140be6))

## [2.39.0](https://github.com/sidorares/react-x11/compare/v2.38.0...v2.39.0) (2026-10-03)


### Features

* **cocoa:** a sprite turned out of the plane goes on a layer through its matrix3d, so a box an element draws in a perspective is drawn by Core Animation on the GPU ([#859](https://github.com/sidorares/react-x11/issues/859)) ([2d7ae80](https://github.com/sidorares/react-x11/commit/2d7ae8068095661463ff6c2caa0bea07df7e3802))

## [2.38.0](https://github.com/sidorares/react-x11/compare/v2.37.0...v2.38.0) (2026-10-03)


### Features

* **cocoa:** a &lt;Frame&gt; pane's &lt;video src&gt; plays, on a player its host makes for it, where a pane runs no AppKit and a player made there never heard from AVFoundation, so a page's video in the browser example sat on its poster and a press did nothing ([#856](https://github.com/sidorares/react-x11/issues/856)) ([85651c6](https://github.com/sidorares/react-x11/commit/85651c6d038d355c1a630a2c483585f4e9dafa3f))


### Performance Improvements

* **cocoa:** a node inside a scroll pane that is scrolling gets no layer and keeps none, so a wheel over a list whose rows fade on hover costs a frame what it did before rows could go on layers, 57% of a core where it took 66% ([#857](https://github.com/sidorares/react-x11/issues/857)) ([4e6cca8](https://github.com/sidorares/react-x11/commit/4e6cca8c6c0415b02733f311c27ff70b7ec87c46))

## [2.37.0](https://github.com/sidorares/react-x11/compare/v2.36.0...v2.37.0) (2026-10-03)


### Features

* **test:** renderX11 takes an appearance option and react-x11/test exports setAppearance, so a test can pin reduced motion, contrast and the accent and change them while mounted ([#854](https://github.com/sidorares/react-x11/issues/854)) ([9d90caa](https://github.com/sidorares/react-x11/commit/9d90caa74cd945177cb06407dfc5cc9d32a621fd))

## [2.36.0](https://github.com/sidorares/react-x11/compare/v2.35.0...v2.36.0) (2026-10-02)


### Features

* **cocoa:** a sprite listed before another of its element's that the frame turns down, and that the other overlaps, is turned down with it in that frame, so an element may offer parts its later ones overlap on the word that those are lifted too, where it had to keep every such part for itself ([#852](https://github.com/sidorares/react-x11/issues/852)) ([e88e2fb](https://github.com/sidorares/react-x11/commit/e88e2fb93544e071c0db07973d5bccc7bfa2fd72))


### Bug Fixes

* fillText places its text where textAlign and textBaseline say on macOS and Windows, centred on its x, ended at it or hung from the top of its em box, where the native context drew every string from the left end of its alphabetic baseline whatever the two said ([#853](https://github.com/sidorares/react-x11/issues/853)) ([a7ad0d3](https://github.com/sidorares/react-x11/commit/a7ad0d3bedb91af60deff98ac4c43af665fb243d))
* **types:** DesktopSettings declares animations, the reduced-motion half core answers on every backend and its own loops and ProgressBar read, where a TypeScript app could not read it without a cast ([#851](https://github.com/sidorares/react-x11/issues/851)) ([a051925](https://github.com/sidorares/react-x11/commit/a0519253093c63263a8d0e3aad500b89f81db378))


### Performance Improvements

* **animation:** a loop stops while everything it can draw is out of sight, scrolled out of its pane, clipped away by a box above it or outside the window, and runs again from the top when it comes back, where twenty indeterminate bars scrolled out of a list kept 75 frames and 75 layout passes a second going on macOS ([#847](https://github.com/sidorares/react-x11/issues/847)) ([988f7fe](https://github.com/sidorares/react-x11/commit/988f7fefe9e1e929460618a6d25b580967038b8f))
* **cocoa:** a loop on a row of a list runs in the render server, its layer cut to the list's box and the scrollbar's thumb lifted above it, and a loop the clock runs is offered again once the scene would take it, where it is in its cycle, where every row under the bar's track or half out of the list, and every loop turned down once, ran on the clock at the display's rate ([#848](https://github.com/sidorares/react-x11/issues/848)) ([5c45634](https://github.com/sidorares/react-x11/commit/5c456346041181d0c855e0dc8dfd80100c7bacd5))
* **cocoa:** an indeterminate ProgressBar slides in the render server, a loop on an inset of a box out of the flow that no pointer lands on running as its layer's position, cut to the rounded track it slides in, where every bar on screen cost a layout pass and a frame at the display's rate, 16% of a core on an M1 Pro at 75 Hz ([#849](https://github.com/sidorares/react-x11/issues/849)) ([9c568a0](https://github.com/sidorares/react-x11/commit/9c568a06b4d0dcd97c711cd850c6d7c171a74716))

## [2.35.0](https://github.com/sidorares/react-x11/compare/v2.34.0...v2.35.0) (2026-10-02)


### Features

* **cocoa:** @windowkit/appkit ^0.22.0, so a &lt;video src&gt; plays with AVFoundation, a VideoFrames sink goes on a layer with no window frame per push, a select drops AppKit's own menu and text on a Retina display is set at its point size, where the range admitted 0.19 alone and none of the four reached a Mac ([#845](https://github.com/sidorares/react-x11/issues/845)) ([5e3e97d](https://github.com/sidorares/react-x11/commit/5e3e97dd186439f765d67826b2b1dd1bc816be16))
* **cocoa:** a sprite none of which shows stays on its layer, cut to show nothing, and a rounded clip a square ancestor cuts again is a box in a box, so a page of shimmer cards in a pane that scrolls is all on layers, where the cards outside the pane or at its edge kept their element's clock running ([#844](https://github.com/sidorares/react-x11/issues/844)) ([fb507a2](https://github.com/sidorares/react-x11/commit/fb507a2152c6d72d557bb36b2692bfccedb8d50d))

## [2.34.0](https://github.com/sidorares/react-x11/compare/v2.33.0...v2.34.0) (2026-10-02)


### Features

* **cocoa:** a sprite may be inside another of its element's, parent, its layer lifted in the other's and the other's raster painted without it, so a spinner turning in a card that fades runs in the render server, where it ran on its element's clock and painted the card's layer again at every frame ([#842](https://github.com/sidorares/react-x11/issues/842)) ([a1f89ea](https://github.com/sidorares/react-x11/commit/a1f89eadfe0013e5a9b4c964279d46be9a6164cb))

## [2.33.0](https://github.com/sidorares/react-x11/compare/v2.32.0...v2.33.0) (2026-10-02)


### Features

* &lt;video src&gt; plays a file or URL with AVFoundation on macOS, on the player's own layer lifted into the picture or copied into it while something is drawn over it, with HTML's props, events and ref ([#837](https://github.com/sidorares/react-x11/issues/837)) ([c152080](https://github.com/sidorares/react-x11/commit/c152080a77a2b12982fc366f57576397ea2300db))
* &lt;video&gt;, frames an application decodes into a VideoFrames sink, drawn on every backend and lifted onto a layer of its own on macOS where every push reaches the screen with no frame of the window's, and objectFit for &lt;video&gt; and &lt;image&gt; ([#836](https://github.com/sidorares/react-x11/issues/836)) ([1c19ada](https://github.com/sidorares/react-x11/commit/1c19ada22078f8b3ca217e7d10268f225ca51d3b))
* **cocoa:** a sprite's clip may have round corners, clipRadius, which the box its layer is cut in takes, so a part that reaches a rounded card's corners is lifted, where a clip could only be a rectangle and its element kept such a part on its own clock ([#838](https://github.com/sidorares/react-x11/issues/838)) ([b835bf2](https://github.com/sidorares/react-x11/commit/b835bf287f919b869d5f8cde2bd0b05367586e0d))


### Bug Fixes

* **cocoa:** text on a Retina display is set at its point size, so a 13px system-font label is as wide as AppKit sets it and an emoji is wider than 1em, where a font made at its device pixel size was the face as CoreText sets it at twice the size ([#840](https://github.com/sidorares/react-x11/issues/840)) ([fc4d4f0](https://github.com/sidorares/react-x11/commit/fc4d4f09cbc3118c5b588fcfd298a6cdbb49a0fc))

## [2.32.0](https://github.com/sidorares/react-x11/compare/v2.31.0...v2.32.0) (2026-10-02)


### Features

* **ntk:** react-x11/ntk exports decodeImageBytes, the ladder &lt;image&gt; decodes bytes with, so an element that draws images of its own shows a WebP where an &lt;image&gt; does, where @react-x11/components' &lt;Html&gt; decoded through ntk's PNG and JPEG alone ([#834](https://github.com/sidorares/react-x11/issues/834)) ([47c4dc2](https://github.com/sidorares/react-x11/commit/47c4dc295feb53f135a05e960ebc0201262fad44))

## [2.31.0](https://github.com/sidorares/react-x11/compare/v2.30.0...v2.31.0) (2026-10-02)


### Features

* **image:** &lt;image&gt; shows WebP, and under Bun decodes every format with Bun.Image off the JavaScript thread, where a WebP did not decode at all and a 1080p JPEG held the JavaScript thread for ~110ms ([#832](https://github.com/sidorares/react-x11/issues/832)) ([80aed23](https://github.com/sidorares/react-x11/commit/80aed23049c67df4c9fda5f5149b56f7b360edc7))


### Bug Fixes

* **layout:** nothing grows in the pass that measures floors, and an empty box stretched there is floored at its own edges, so a &lt;Select&gt; picked to a longer value or narrowed in place shows its caption, where its spacer kept the room the first caption left and the new one was elided ([#830](https://github.com/sidorares/react-x11/issues/830)) ([c39965e](https://github.com/sidorares/react-x11/commit/c39965e2a390e2f548e5f0871e4f576cfd456c57))

## [2.30.0](https://github.com/sidorares/react-x11/compare/v2.29.0...v2.30.0) (2026-10-02)


### Features

* **cocoa:** a &lt;Select&gt;'s list is the platform's own menu where the bridge drops one, the chosen option over the trigger and AppKit's tracking, and nativeMenu asks for it under a drawn trigger too, where every select's menu on macOS was a popup drawn to look like an NSMenu ([#829](https://github.com/sidorares/react-x11/issues/829)) ([a0ced20](https://github.com/sidorares/react-x11/commit/a0ced2042d006ee58f2673ff2d332e6205b1e5fe))
* **cocoa:** a sprite is cut to its clip and to every clipping ancestor's with square corners, its layer in a box that masks to them, so a part under overflow: hidden or scrolled half out of its pane is lifted, where it ran on the JavaScript clock ([#828](https://github.com/sidorares/react-x11/issues/828)) ([ba7c9fa](https://github.com/sidorares/react-x11/commit/ba7c9fa0380fc51d32fca420f4806083ea4a2f5c)), closes [#827](https://github.com/sidorares/react-x11/issues/827)


### Bug Fixes

* **cocoa:** a window a &lt;Frame&gt; pane makes besides its own, a menu, a dropdown's sheet, a tooltip or a dialog, is made by the host and shown where the pane placed it, where it was an NSWindow in a process that runs no AppKit and never reached the screen ([#825](https://github.com/sidorares/react-x11/issues/825)) ([be4ecf7](https://github.com/sidorares/react-x11/commit/be4ecf748cf966253eec3a7a712e6a0e47557d68))

## [2.29.0](https://github.com/sidorares/react-x11/compare/v2.28.0...v2.29.0) (2026-10-02)


### Features

* **cocoa:** an element hands the surface presenter parts of its drawing, sprites, each lifted onto a layer of its own under promotion's rules and animated by the render server, where an animation inside a drawn element was JavaScript frames ([#821](https://github.com/sidorares/react-x11/issues/821)) ([db06ffd](https://github.com/sidorares/react-x11/commit/db06ffd057986c9e53486f168a36a7db433f42d7)), closes [#819](https://github.com/sidorares/react-x11/issues/819)


### Bug Fixes

* **deps:** @windowkit/appkit 0.19.0, so that sprites lift, with a transform as a matrix and a negative delay, and a window is colour-managed on a wide-gamut display, where its bitmap was more saturated than its CSS colours and a promoted node changed colour on its layer ([#823](https://github.com/sidorares/react-x11/issues/823)) ([231e7aa](https://github.com/sidorares/react-x11/commit/231e7aa75386b69f2005e952d9556252c393caa9)), closes [#820](https://github.com/sidorares/react-x11/issues/820)

## [2.28.0](https://github.com/sidorares/react-x11/compare/v2.27.0...v2.28.0) (2026-10-02)


### Features

* **cocoa:** an opacity transition or loop runs in the render server, on a promoted box that fades as one group, where every fade was JS frames; a box inside a faded one stays in the group, and one given back inside a promoted box is painted into its raster again ([#818](https://github.com/sidorares/react-x11/issues/818)) ([323f655](https://github.com/sidorares/react-x11/commit/323f6556d52bf6b578431b6de185c938fc467842)), closes [#817](https://github.com/sidorares/react-x11/issues/817)


### Bug Fixes

* **damage:** focus moving inside a scroll pane repaints the focus rings, not the viewport, and a focus that scrolls the pane takes the blit ([#815](https://github.com/sidorares/react-x11/issues/815)) ([8abdbf3](https://github.com/sidorares/react-x11/commit/8abdbf3a6acf58195f1c94ec3cf2d658d284d3ff)), closes [#813](https://github.com/sidorares/react-x11/issues/813)

## [2.27.0](https://github.com/sidorares/react-x11/compare/v2.26.3...v2.27.0) (2026-10-02)


### Features

* **cocoa:** a surface drawn under an alpha below 1 is drawn from its pixels scaled by it, at a fifth of what CoreGraphics' own alpha cost, and the context says so as fadesSurfacesCheaply ([#812](https://github.com/sidorares/react-x11/issues/812)) ([be174bf](https://github.com/sidorares/react-x11/commit/be174bfbd8f055da433d3bf1642943d2b473d0af))


### Bug Fixes

* **deps:** ntk 8.17.8, so the playground loads without SharedArrayBuffer ([#809](https://github.com/sidorares/react-x11/issues/809)) ([855bddd](https://github.com/sidorares/react-x11/commit/855bddd2948db492675c40ac8c6f7973cd4a7196))


### Performance Improvements

* **deps:** @windowkit/appkit 0.18.0, whose ctxDrawSurfaceFaded draws a surface under an alpha below 1 at a fifth of what CoreGraphics' own alpha cost ([#814](https://github.com/sidorares/react-x11/issues/814)) ([bb95109](https://github.com/sidorares/react-x11/commit/bb95109d6d91ef89926a21e0d17899396c52f6de))

## [2.26.3](https://github.com/sidorares/react-x11/compare/v2.26.2...v2.26.3) (2026-09-30)


### Bug Fixes

* **cocoa:** -apple-system and BlinkMacSystemFont are the system font ([#803](https://github.com/sidorares/react-x11/issues/803)) ([8d067ca](https://github.com/sidorares/react-x11/commit/8d067ca9a708da69d6fba793b9572829f0413949))

## [2.26.2](https://github.com/sidorares/react-x11/compare/v2.26.1...v2.26.2) (2026-09-30)


### Bug Fixes

* **cocoa:** a window that is not the active one does not hover, and a composited pane hears the pointer leave ([#800](https://github.com/sidorares/react-x11/issues/800)) ([0f28ace](https://github.com/sidorares/react-x11/commit/0f28acec67826ae5f2d0cceda8b7bc7517209922))

## [2.26.1](https://github.com/sidorares/react-x11/compare/v2.26.0...v2.26.1) (2026-09-30)


### Bug Fixes

* **cocoa:** an empty paragraph is one line, so an empty field's caret is as tall as its text ([#798](https://github.com/sidorares/react-x11/issues/798)) ([1234dca](https://github.com/sidorares/react-x11/commit/1234dcae305065a34354c7225031bfea9fa4aa83))

## [2.26.0](https://github.com/sidorares/react-x11/compare/v2.25.0...v2.26.0) (2026-09-30)


### Features

* **select:** labelStyle and chevronStyle, so a select in another look is the widget restyled ([#796](https://github.com/sidorares/react-x11/issues/796)) ([9261dd2](https://github.com/sidorares/react-x11/commit/9261dd23f10af2059e31d5fb606b2c830985eaa6))

## [2.25.0](https://github.com/sidorares/react-x11/compare/v2.24.1...v2.25.0) (2026-09-30)


### Features

* **events:** hover follows content that moves under a still pointer ([#793](https://github.com/sidorares/react-x11/issues/793)) ([b701475](https://github.com/sidorares/react-x11/commit/b701475c2bfaececf864d350fb5d6c75af0659c0))
* **node:** an element says what it draws fixed to its scroll pane's viewport, and the pane's blit repaints it ([#795](https://github.com/sidorares/react-x11/issues/795)) ([533a8b8](https://github.com/sidorares/react-x11/commit/533a8b846158804a1020350cb33595f3112e1079))


### Performance Improvements

* **backend:** a rect's or a rounded rect's shadow is drawn from a tile made once ([#794](https://github.com/sidorares/react-x11/issues/794)) ([2a5ec35](https://github.com/sidorares/react-x11/commit/2a5ec35e976de85e07a05c4a4e103c2b17cb9843))
* **deps:** dbus-native 0.16.0, whose introspection XML loads with the first proxy ([#791](https://github.com/sidorares/react-x11/issues/791)) ([718dd32](https://github.com/sidorares/react-x11/commit/718dd32a6ef8ec290fd2f297ec01234244bdef30))

## [2.24.1](https://github.com/sidorares/react-x11/compare/v2.24.0...v2.24.1) (2026-09-29)


### Bug Fixes

* **floors:** a root measured alone is laid out in what its column offers it ([#787](https://github.com/sidorares/react-x11/issues/787)) ([aee3e51](https://github.com/sidorares/react-x11/commit/aee3e517203ba9c23b14e35061d4fe6f401fbd3b))
* **layout:** a hidden subtree is not walked, so a pane in a hidden tab cannot throw ([#784](https://github.com/sidorares/react-x11/issues/784)) ([afb2b08](https://github.com/sidorares/react-x11/commit/afb2b082f9c95b05cc4e9ae2c9d888d5945b1eb1))
* **paint:** a fade's surface is drawn again when its first paint finds ink past its size ([#785](https://github.com/sidorares/react-x11/issues/785)) ([6ab3946](https://github.com/sidorares/react-x11/commit/6ab394601ed17b944d609d36e328e0e7add7ef59))
* **teardown:** a root's XSETTINGS and compositing watches leave with it ([#782](https://github.com/sidorares/react-x11/issues/782)) ([392c3b7](https://github.com/sidorares/react-x11/commit/392c3b750b3df613bf25e4fffce2d6dc1533fcb1))
* **text:** a paragraph claims its glyphs' ink past its lines, not only the lines ([#786](https://github.com/sidorares/react-x11/issues/786)) ([7ee61f6](https://github.com/sidorares/react-x11/commit/7ee61f6e368207c87c62a491ad154420bd3d2383))

## [2.24.0](https://github.com/sidorares/react-x11/compare/v2.23.2...v2.24.0) (2026-09-29)


### Features

* **damage:** an element says how far it draws past its box (paintOverhang) ([#781](https://github.com/sidorares/react-x11/issues/781)) ([694a9d4](https://github.com/sidorares/react-x11/commit/694a9d4b782143922958c2d4309ea397ea400191))


### Bug Fixes

* **damage:** a frame whose claims all lie outside the window paints nothing ([#778](https://github.com/sidorares/react-x11/issues/778)) ([b75d557](https://github.com/sidorares/react-x11/commit/b75d55708fc89d233a3165427a1d645f51a3dd9a))
* **paint:** cull a child by what it paints, not by its box ([#779](https://github.com/sidorares/react-x11/issues/779)) ([578a5d1](https://github.com/sidorares/react-x11/commit/578a5d1e4efefa53780d0b944b2a25a5974a9155))

## [2.23.2](https://github.com/sidorares/react-x11/compare/v2.23.1...v2.23.2) (2026-09-29)


### Bug Fixes

* **damage:** a box of no area with an outline or a shadow claims them when it moves ([#776](https://github.com/sidorares/react-x11/issues/776)) ([d0b7abd](https://github.com/sidorares/react-x11/commit/d0b7abd8de7c5537bb704f00de2d9ece7a844421))
* **damage:** a box that starts clipping claims what its children drew past it ([#775](https://github.com/sidorares/react-x11/issues/775)) ([b1670b8](https://github.com/sidorares/react-x11/commit/b1670b8ad31b58bd4ea88abb89a06a63db4b61e9))
* **damage:** a paragraph claims the ink it will be drawn with once layout has run ([#777](https://github.com/sidorares/react-x11/issues/777)) ([6db0a1c](https://github.com/sidorares/react-x11/commit/6db0a1ca0a5b25e099c5e295f1b678a8e20e017f))
* **damage:** a paragraph that moves claims its ink past its box ([#774](https://github.com/sidorares/react-x11/issues/774)) ([02a52df](https://github.com/sidorares/react-x11/commit/02a52df9b12ddfa0fcff60b0ac543f59ed820092))
* **damage:** a paragraph's ink past its box is known before its first paint ([#772](https://github.com/sidorares/react-x11/issues/772)) ([ca59f53](https://github.com/sidorares/react-x11/commit/ca59f5341b8c687dedc1937ab4510b7c698761c8))
* **damage:** a paragraph's ink past its box is part of what it claims and paints ([#768](https://github.com/sidorares/react-x11/issues/768)) ([f21dfca](https://github.com/sidorares/react-x11/commit/f21dfca481cfb8aa6a665b66be29d71b688bd8d1))
* **damage:** a resize that changes a box's clamped radius claims the whole box ([#773](https://github.com/sidorares/react-x11/issues/773)) ([774c290](https://github.com/sidorares/react-x11/commit/774c290eb5af5a8c295dec08d94b182568576e02))
* **damage:** a text's characters or span arriving or leaving repaints the text ([#766](https://github.com/sidorares/react-x11/issues/766)) ([b9eef3d](https://github.com/sidorares/react-x11/commit/b9eef3d5298e128651a5d5c4b737e48590874102))
* **frame:** a composited pane's cursor is shown over it ([#767](https://github.com/sidorares/react-x11/issues/767)) ([45e072b](https://github.com/sidorares/react-x11/commit/45e072b9c5cccc13843b0e66faa15c8f66dc1bd9))
* **scrollbar:** a pane thinner than its bar shows none across it ([#770](https://github.com/sidorares/react-x11/issues/770)) ([81daf47](https://github.com/sidorares/react-x11/commit/81daf478225f63be5226b21b90de4a4eb3c1af8c))

## [2.23.1](https://github.com/sidorares/react-x11/compare/v2.23.0...v2.23.1) (2026-09-29)


### Bug Fixes

* **cocoa:** a pane frame after a full one is drawn over it, not over the frame before ([#763](https://github.com/sidorares/react-x11/issues/763)) ([35308a3](https://github.com/sidorares/react-x11/commit/35308a38f5323bb25240573f10bb6c685ef9c1bb))
* **styles:** a colour no backend can parse is an error at the commit, and dropped at the paint instead of thrown from it ([#749](https://github.com/sidorares/react-x11/issues/749)) ([ce23aae](https://github.com/sidorares/react-x11/commit/ce23aaef87b8a7c06090b87db111b72cafb81af5))


### Performance Improvements

* **floors:** a block inset across its column by a length is still a spine root ([#761](https://github.com/sidorares/react-x11/issues/761)) ([0a40de9](https://github.com/sidorares/react-x11/commit/0a40de9f95db3c577c9717b1f5cf446b89976e40))
* **floors:** work out the widths a column offers its spine roots once a column ([#764](https://github.com/sidorares/react-x11/issues/764)) ([c2688ab](https://github.com/sidorares/react-x11/commit/c2688ab25fb8310da8afb0a4ab733fefa093379e))
* **text:** answer a measure at a width already shaped for without a string key or a font lookup ([#758](https://github.com/sidorares/react-x11/issues/758)) ([0075f11](https://github.com/sidorares/react-x11/commit/0075f11cbf6b8173604fe3f73fb4a6e1985f0eb5))
* **text:** reuse a paragraph's wider layout at a narrower width all its lines fit ([#765](https://github.com/sidorares/react-x11/issues/765)) ([c994fed](https://github.com/sidorares/react-x11/commit/c994fed1bfba27588e63d1becaf7bb266e7e9dad))

## [2.23.0](https://github.com/sidorares/react-x11/compare/v2.22.13...v2.23.0) (2026-09-29)


### Features

* **events:** a drawn element names the cursor for the point under the pointer ([#757](https://github.com/sidorares/react-x11/issues/757)) ([feeed72](https://github.com/sidorares/react-x11/commit/feeed72e56a59dfa24d1331c496e59f872bcd173))


### Bug Fixes

* **focus:** a press focuses without scrolling, and a node larger than its viewport scrolls the least ([#756](https://github.com/sidorares/react-x11/issues/756)) ([e4f888e](https://github.com/sidorares/react-x11/commit/e4f888ecc3f3b669c92cad4f461f99b539d20e16))
* **frame:** a wheel notch over a composited pane scrolls it one notch ([#755](https://github.com/sidorares/react-x11/issues/755)) ([9d65a43](https://github.com/sidorares/react-x11/commit/9d65a43aa9b10093f7db0462a5519bffc29eaf9f))
* **styles:** a layout value the layout cannot take is an error where it is written, and never a throw from the frame ([#750](https://github.com/sidorares/react-x11/issues/750)) ([1d8b873](https://github.com/sidorares/react-x11/commit/1d8b873a6109d4de4716eded727913b51326de33))
* **text:** a text value no engine can set type with is an error where it is written, and inherited past where it is not ([#751](https://github.com/sidorares/react-x11/issues/751)) ([06f5f23](https://github.com/sidorares/react-x11/commit/06f5f23bdb96cc247acc62dba9fb58149d70a221))


### Performance Improvements

* **animation:** ask whether a grid's tracks moved only of a layout host ([#754](https://github.com/sidorares/react-x11/issues/754)) ([83701f9](https://github.com/sidorares/react-x11/commit/83701f92b79e84d36c3523adbdec43f1d17f9294))
* **palette:** answer the same snapshot of the desktop with the same palette by identity ([#753](https://github.com/sidorares/react-x11/issues/753)) ([7f65b1e](https://github.com/sidorares/react-x11/commit/7f65b1e4ac46efdab4d44a68ac873c639bb4b78d))

## [2.22.13](https://github.com/sidorares/react-x11/compare/v2.22.12...v2.22.13) (2026-09-28)


### Bug Fixes

* **cocoa:** a &lt;Frame&gt; pane stays on its main thread, with its IPC channel ([#747](https://github.com/sidorares/react-x11/issues/747)) ([fe20807](https://github.com/sidorares/react-x11/commit/fe20807ce199781569305d80a860103de9f54668))

## [2.22.12](https://github.com/sidorares/react-x11/compare/v2.22.11...v2.22.12) (2026-09-28)


### Bug Fixes

* **style:** a row or column gap a style drops falls back to its gap ([#738](https://github.com/sidorares/react-x11/issues/738)) ([e2b756f](https://github.com/sidorares/react-x11/commit/e2b756fb15c88bf8cf3a852c66af64e8b6326f89))


### Performance Improvements

* **a11y:** the AT-SPI bridge says nothing with nobody listening ([#728](https://github.com/sidorares/react-x11/issues/728)) ([a3af75d](https://github.com/sidorares/react-x11/commit/a3af75dc00d4acab22e164af3b2c2af2f783a249))
* **floors:** one stale collection a frame, and a column's styles read once ([#735](https://github.com/sidorares/react-x11/issues/735)) ([a7081d0](https://github.com/sidorares/react-x11/commit/a7081d0e76fc0f3f72c2af28920769767040b701))
* **fonts:** a root warms the face its menus are set in as it connects ([#741](https://github.com/sidorares/react-x11/issues/741)) ([7dcca05](https://github.com/sidorares/react-x11/commit/7dcca05dd07cdc32ba596884e91a8409fd27e2b6))
* **layout:** a column's floor reads its boxes' margins once per style ([#731](https://github.com/sidorares/react-x11/issues/731)) ([5a3429d](https://github.com/sidorares/react-x11/commit/5a3429d07866a4e9626538fc10fd8f5815880929))
* **layout:** a pane's measure hands each box it read to the walk that places it ([#736](https://github.com/sidorares/react-x11/issues/736)) ([21ce0e1](https://github.com/sidorares/react-x11/commit/21ce0e12b6f1e861a4dc3e86e01b59424abdbf56))
* **scroll:** a box whose children did not move keeps its content reach ([#734](https://github.com/sidorares/react-x11/issues/734)) ([38895b4](https://github.com/sidorares/react-x11/commit/38895b4e4378f04e8370137039aee98308f47c60))
* **style:** applyLayoutStyle walks the keys the two styles carry ([#739](https://github.com/sidorares/react-x11/issues/739)) ([0f1adf1](https://github.com/sidorares/react-x11/commit/0f1adf18a2ef0e16242219e7107fe868b1b3eab2))
* **yoga:** the layout engine is compiled from its bytes, not fetched ([#740](https://github.com/sidorares/react-x11/issues/740)) ([b359cbd](https://github.com/sidorares/react-x11/commit/b359cbda0444b00e418f300a6b46b7c5e83eec82))

## [2.22.11](https://github.com/sidorares/react-x11/compare/v2.22.10...v2.22.11) (2026-09-28)


### Bug Fixes

* **cocoa:** a wrapped native button gets its bezel, on @windowkit/appkit 0.16.0 ([#725](https://github.com/sidorares/react-x11/issues/725)) ([a0bfecf](https://github.com/sidorares/react-x11/commit/a0bfecf9ea2d96f9250d915cf86b4ed13d990cf4))
* **window:** a resize sends no position, and a move no size ([#726](https://github.com/sidorares/react-x11/issues/726)) ([65e7574](https://github.com/sidorares/react-x11/commit/65e7574b211c4331849ffc5bf65a8e96e08d12f2))

## [2.22.10](https://github.com/sidorares/react-x11/compare/v2.22.9...v2.22.10) (2026-09-28)


### Bug Fixes

* **button:** a native label that wraps grows the button, and the bezel with it ([#723](https://github.com/sidorares/react-x11/issues/723)) ([9165e97](https://github.com/sidorares/react-x11/commit/9165e97d183c1958ab49231ddb737ab0465ebf23))
* **cocoa:** a &lt;glarea&gt;'s frame and its overlay go out together ([#722](https://github.com/sidorares/react-x11/issues/722)) ([ff901db](https://github.com/sidorares/react-x11/commit/ff901db8a2ebe3e46e31550184ad7cfeb6559f1f))


### Performance Improvements

* **a11y:** both bridges pace what they push, and reads are never stale ([#719](https://github.com/sidorares/react-x11/issues/719)) ([193c1b6](https://github.com/sidorares/react-x11/commit/193c1b6b4c3c504d43c9bdb4e5f0a96de5570183))
* **layout:** a named size that neither shrinks nor grows is floored by nothing ([#721](https://github.com/sidorares/react-x11/issues/721)) ([287b548](https://github.com/sidorares/react-x11/commit/287b548836e9eee885b56d67f8187f070506fbbc))

## [2.22.9](https://github.com/sidorares/react-x11/compare/v2.22.8...v2.22.9) (2026-09-28)


### Bug Fixes

* **glarea:** an X11 pane is cut to what its child paints ([#717](https://github.com/sidorares/react-x11/issues/717)) ([bd16512](https://github.com/sidorares/react-x11/commit/bd16512d6904c4aec2cc0b6b238ddbef913343d8))
* **glarea:** X11 panes are their children's, and move with their pixels ([#715](https://github.com/sidorares/react-x11/issues/715)) ([c3e6d0e](https://github.com/sidorares/react-x11/commit/c3e6d0e29230351a00cba273f3142b0c20f42b44))

## [2.22.8](https://github.com/sidorares/react-x11/compare/v2.22.7...v2.22.8) (2026-09-26)


### Bug Fixes

* **cocoa:** a laid-out run hangs off the span it came from, as ntk's does ([#710](https://github.com/sidorares/react-x11/issues/710)) ([4bb5f5a](https://github.com/sidorares/react-x11/commit/4bb5f5a04d58373277c1ef5caccee1a2835eeb1d))
* **text:** the engine splits a line's leading, and &lt;text&gt; no longer moves it again ([#709](https://github.com/sidorares/react-x11/issues/709)) ([d9b8dae](https://github.com/sidorares/react-x11/commit/d9b8dae0378ad57174818f0b460a435ca708a7f0))

## [2.22.7](https://github.com/sidorares/react-x11/compare/v2.22.6...v2.22.7) (2026-09-25)


### Performance Improvements

* **cocoa:** a paragraph laid out at another width reuses its typesetter ([#707](https://github.com/sidorares/react-x11/issues/707)) ([ba1b637](https://github.com/sidorares/react-x11/commit/ba1b637a04c30226ef27ef71af8e02f6a12bc482))
* **cocoa:** a scroll blit's band is copied once, as its frame takes its buffer ([#706](https://github.com/sidorares/react-x11/issues/706)) ([567b544](https://github.com/sidorares/react-x11/commit/567b54401f60c125badb222ff6ec68f5d7b95392))

## [2.22.6](https://github.com/sidorares/react-x11/compare/v2.22.5...v2.22.6) (2026-09-25)


### Performance Improvements

* **layout:** the width pass shapes only the text a floor is read from ([#704](https://github.com/sidorares/react-x11/issues/704)) ([a97ea76](https://github.com/sidorares/react-x11/commit/a97ea763b9f94d802271cbe63832738748b82945))

## [2.22.5](https://github.com/sidorares/react-x11/compare/v2.22.4...v2.22.5) (2026-09-25)


### Performance Improvements

* **scroll:** a document in a rounded card scrolls by blitting ([#702](https://github.com/sidorares/react-x11/issues/702)) ([7eac0ea](https://github.com/sidorares/react-x11/commit/7eac0eaa34c5c407c54a03916a818b1109583e43))

## [2.22.4](https://github.com/sidorares/react-x11/compare/v2.22.3...v2.22.4) (2026-09-25)


### Performance Improvements

* **layout:** a change in a big tree costs the change, not the tree ([#700](https://github.com/sidorares/react-x11/issues/700)) ([4b68939](https://github.com/sidorares/react-x11/commit/4b689391080cf0a6e45c26273ff25666b69faf65))

## [2.22.3](https://github.com/sidorares/react-x11/compare/v2.22.2...v2.22.3) (2026-09-25)


### Bug Fixes

* **scroll:** a thumb drag moves whole device pixels ([#698](https://github.com/sidorares/react-x11/issues/698)) ([ec51d6c](https://github.com/sidorares/react-x11/commit/ec51d6c5582d3cb18e943ddaf8c6fe8a6ce2349c)), closes [#697](https://github.com/sidorares/react-x11/issues/697)

## [2.22.2](https://github.com/sidorares/react-x11/compare/v2.22.1...v2.22.2) (2026-09-25)


### Performance Improvements

* **cocoa:** a rounded box keeps its corners by reading them back, not through a path clip ([#693](https://github.com/sidorares/react-x11/issues/693)) ([#695](https://github.com/sidorares/react-x11/issues/695)) ([a56564b](https://github.com/sidorares/react-x11/commit/a56564b9631f609c035ad5412beef3844b2a2113))

## [2.22.1](https://github.com/sidorares/react-x11/compare/v2.22.0...v2.22.1) (2026-09-24)


### Bug Fixes

* **scroll-blit:** a rounded pane with furniture in two corners blits a pan either way ([#691](https://github.com/sidorares/react-x11/issues/691)) ([#692](https://github.com/sidorares/react-x11/issues/692)) ([370ffa1](https://github.com/sidorares/react-x11/commit/370ffa1be3e62248d86eb9afce2649c10fbcd967))

## [2.22.0](https://github.com/sidorares/react-x11/compare/v2.21.2...v2.22.0) (2026-09-24)


### Features

* **scroll:** an element's pan pins the furniture inside its region ([#688](https://github.com/sidorares/react-x11/issues/688)) ([cd31042](https://github.com/sidorares/react-x11/commit/cd31042965977b6406aa5e9c931f730d96762828)), closes [#682](https://github.com/sidorares/react-x11/issues/682)


### Bug Fixes

* **paint:** a box that only moved no longer warns of an unknown reason ([#686](https://github.com/sidorares/react-x11/issues/686)) ([9f7fd7c](https://github.com/sidorares/react-x11/commit/9f7fd7c058476fbc4af291bd668e213ea3ed0ed1))
* **scroll:** a thumb is never longer than its track ([#687](https://github.com/sidorares/react-x11/issues/687)) ([e8ff79e](https://github.com/sidorares/react-x11/commit/e8ff79ef7f43a3838e36705aa635bd769baf3786))
* **win32:** @windowkit/win32 ^0.0.5, the bridge whose popups a press does not activate ([#680](https://github.com/sidorares/react-x11/issues/680)) ([060df8e](https://github.com/sidorares/react-x11/commit/060df8e00a20078898abf6242188d784fd86b30e))


### Performance Improvements

* **paint:** a rounded box clips its children to its rectangle and puts its corners back ([#690](https://github.com/sidorares/react-x11/issues/690)) ([f3b2ad9](https://github.com/sidorares/react-x11/commit/f3b2ad9ecebbf66dd4378fce7db004104248181f))
* **paint:** a subtree that only moved is copied, not repainted ([#689](https://github.com/sidorares/react-x11/issues/689)) ([5a8b784](https://github.com/sidorares/react-x11/commit/5a8b78499910c4e54e2cb8888cb9512cf808b5c5))

## [2.21.2](https://github.com/sidorares/react-x11/compare/v2.21.1...v2.21.2) (2026-09-24)


### Bug Fixes

* **win32:** a frame clock that missed a tick is trusted again when it ticks ([#678](https://github.com/sidorares/react-x11/issues/678)) ([d6c1703](https://github.com/sidorares/react-x11/commit/d6c17038b160fc6eb50cd20668226e94b5f5d1e0))

## [2.21.1](https://github.com/sidorares/react-x11/compare/v2.21.0...v2.21.1) (2026-09-24)


### Bug Fixes

* **win32:** @windowkit/win32 ^0.0.4, the bridge with layoutCoverage ([#676](https://github.com/sidorares/react-x11/issues/676)) ([4bab51e](https://github.com/sidorares/react-x11/commit/4bab51ec701fa80c1bf3a3b97217c6a50e6a2138))

## [2.21.0](https://github.com/sidorares/react-x11/compare/v2.20.0...v2.21.0) (2026-09-24)


### Features

* **text:** layout.coverage() — a layout's coverage without a readback ([#674](https://github.com/sidorares/react-x11/issues/674)) ([565a2a0](https://github.com/sidorares/react-x11/commit/565a2a0be53bcbcdeb2dee075a2f2f6f13a7c934))

## [2.20.0](https://github.com/sidorares/react-x11/compare/v2.19.0...v2.20.0) (2026-09-23)


### Features

* **scroll:** an element's pan carries the layers it names over its region ([#671](https://github.com/sidorares/react-x11/issues/671)) ([f3dfb59](https://github.com/sidorares/react-x11/commit/f3dfb5914dee2441d674c8dabe58395121dcb092))


### Performance Improvements

* **layout:** a moved subtree is claimed once and moved, not walked node by node ([#670](https://github.com/sidorares/react-x11/issues/670)) ([6661ead](https://github.com/sidorares/react-x11/commit/6661ead7659be27de2ca686d851c80cf0c62b7eb))

## [2.19.0](https://github.com/sidorares/react-x11/compare/v2.18.6...v2.19.0) (2026-09-23)


### Features

* **backend:** a context says whether it scales text with its transform ([#666](https://github.com/sidorares/react-x11/issues/666)) ([de348c8](https://github.com/sidorares/react-x11/commit/de348c89d87d9a5396ec46a9a0e37567aab98b7d))


### Bug Fixes

* **win32:** depend on @windowkit/win32 ^0.0.3, whose dash offset is pixels ([#665](https://github.com/sidorares/react-x11/issues/665)) ([1b73340](https://github.com/sidorares/react-x11/commit/1b7334077af3e6757c07b95de436b23eaf3c769e))


### Performance Improvements

* **floors:** a change inside a box that sizes itself measures that box alone ([#668](https://github.com/sidorares/react-x11/issues/668)) ([34325fc](https://github.com/sidorares/react-x11/commit/34325fc5004d05b76e002956a0681bb323b0aac4))
* **paint-cache:** a context that only moves its origin still draws from the cache ([#667](https://github.com/sidorares/react-x11/issues/667)) ([034df77](https://github.com/sidorares/react-x11/commit/034df770829e6a4b2bd6c73369c7ddbe1fe68f02))

## [2.18.6](https://github.com/sidorares/react-x11/compare/v2.18.5...v2.18.6) (2026-09-23)


### Bug Fixes

* **backend:** the Windows and macOS context has a lineDashOffset ([#664](https://github.com/sidorares/react-x11/issues/664)) ([bee17a3](https://github.com/sidorares/react-x11/commit/bee17a3d69c60b5e39a48783cec31273b39f6ee2))
* **refresh:** node_modules stays out of the hot graph on Windows ([#661](https://github.com/sidorares/react-x11/issues/661)) ([fa6bd88](https://github.com/sidorares/react-x11/commit/fa6bd8854e2a4ee9b8a3ab8ffb2149c714d0d615))
* **win32:** depend on @windowkit/win32 ^0.0.2, the bridge with layers ([#660](https://github.com/sidorares/react-x11/issues/660)) ([162381c](https://github.com/sidorares/react-x11/commit/162381c9064b1072590f574c2d233283ad27aae7))


### Performance Improvements

* **glarea:** a move inside a surface is its panes' to repaint, not the window's ([#659](https://github.com/sidorares/react-x11/issues/659)) ([fed9e30](https://github.com/sidorares/react-x11/commit/fed9e3015bac3b66ad79dc80d63c5b67d415a5ae))
* load ntk's root only where an X connection is made ([#662](https://github.com/sidorares/react-x11/issues/662)) ([24f9ebf](https://github.com/sidorares/react-x11/commit/24f9ebff861663ac76668c4d928b6c131a9327c0))

## [2.18.5](https://github.com/sidorares/react-x11/compare/v2.18.4...v2.18.5) (2026-09-23)


### Bug Fixes

* **win32:** &lt;glarea&gt; overlay on layers, &lt;Select&gt; popups, and Windows performance ([#656](https://github.com/sidorares/react-x11/issues/656)) ([e002830](https://github.com/sidorares/react-x11/commit/e0028300631a359b6489c843a8b6eef8a6c75f31))


### Performance Improvements

* **win32:** pointer motion and the wheel are held for the next frame ([#657](https://github.com/sidorares/react-x11/issues/657)) ([2e61709](https://github.com/sidorares/react-x11/commit/2e6170969478098e49f0961966e336abfaff6ed5))

## [2.18.4](https://github.com/sidorares/react-x11/compare/v2.18.3...v2.18.4) (2026-09-22)


### Bug Fixes

* **glarea:** on XQuartz a surface's children get no panes, and glOverlay is false ([#654](https://github.com/sidorares/react-x11/issues/654)) ([bea06f2](https://github.com/sidorares/react-x11/commit/bea06f2c86dd9a6c331f695e53e5cb2b4d758859))
* **globalmenu:** a menu bar remounted in its window keeps its menu in the panel ([#652](https://github.com/sidorares/react-x11/issues/652)) ([de0749c](https://github.com/sidorares/react-x11/commit/de0749c6fca5853d23ea40823f95fa80b5012eb3))
* **svg:** an unchanged commit does not rebuild the document ([#650](https://github.com/sidorares/react-x11/issues/650)) ([eb407ef](https://github.com/sidorares/react-x11/commit/eb407ef68810db5bbfe2210bf752a61aa65b1a4c))
* **tray:** an icon switched off and on again keeps its object ([#649](https://github.com/sidorares/react-x11/issues/649)) ([3af149a](https://github.com/sidorares/react-x11/commit/3af149ae437622e0bac01ddfcd8d56760b0f7d4e))

## [2.18.3](https://github.com/sidorares/react-x11/compare/v2.18.2...v2.18.3) (2026-09-22)


### Bug Fixes

* **nodes:** a new ref callback is not a paint change ([#647](https://github.com/sidorares/react-x11/issues/647)) ([09108d4](https://github.com/sidorares/react-x11/commit/09108d415839ed8b5287c63f0ac3b2b838784269))


### Performance Improvements

* **glarea:** a child that only moved is moved on its pane, not repainted ([#645](https://github.com/sidorares/react-x11/issues/645)) ([036f0fd](https://github.com/sidorares/react-x11/commit/036f0fdc67502ae50a2cd8bef0e4c407f1164ec9)), closes [#644](https://github.com/sidorares/react-x11/issues/644)

## [2.18.2](https://github.com/sidorares/react-x11/compare/v2.18.1...v2.18.2) (2026-09-21)


### Bug Fixes

* **cocoa:** draw a &lt;glarea&gt;'s frame after the window's flush in the same tick ([#642](https://github.com/sidorares/react-x11/issues/642)) ([7d1f28f](https://github.com/sidorares/react-x11/commit/7d1f28f33dbed71470c02451ca7eb0092c0cdc63)), closes [#641](https://github.com/sidorares/react-x11/issues/641)

## [2.18.1](https://github.com/sidorares/react-x11/compare/v2.18.0...v2.18.1) (2026-09-21)


### Bug Fixes

* **cocoa:** add and remove standalone layers with implicit actions off ([#639](https://github.com/sidorares/react-x11/issues/639)) ([7ad5bdd](https://github.com/sidorares/react-x11/commit/7ad5bdd72aa2905d88b801d4cb8840525d7cd787)), closes [#638](https://github.com/sidorares/react-x11/issues/638)

## [2.18.0](https://github.com/sidorares/react-x11/compare/v2.17.1...v2.18.0) (2026-09-21)


### Features

* **style:** pointerEvents 'box-none' — the node is not a target, its children are ([#637](https://github.com/sidorares/react-x11/issues/637)) ([11dbdef](https://github.com/sidorares/react-x11/commit/11dbdef0f80d906546e5b1f21e324d3c3d8be743))


### Bug Fixes

* **glarea:** pass the display scale in onDraw's info ([#635](https://github.com/sidorares/react-x11/issues/635)) ([e61b272](https://github.com/sidorares/react-x11/commit/e61b272c77e5adada2f540c4b73f5c11fd122d76))

## [2.17.1](https://github.com/sidorares/react-x11/compare/v2.17.0...v2.17.1) (2026-09-20)


### Bug Fixes

* **cocoa:** phase-lock a &lt;glarea&gt;'s swap gate to the window's frame clock ([#632](https://github.com/sidorares/react-x11/issues/632)) ([dd1cdab](https://github.com/sidorares/react-x11/commit/dd1cdab55fb2edb94800c1f348eb0198ed5281da)), closes [#631](https://github.com/sidorares/react-x11/issues/631)

## [2.17.0](https://github.com/sidorares/react-x11/compare/v2.16.1...v2.17.0) (2026-09-20)


### Features

* a Windows backend, and `<Frame src>` over a shared composition surface ([#627](https://github.com/sidorares/react-x11/issues/627)) ([752c807](https://github.com/sidorares/react-x11/commit/752c807179836e8bce96fb83adb5ec65c4e18e45))

## [2.16.1](https://github.com/sidorares/react-x11/compare/v2.16.0...v2.16.1) (2026-09-18)


### Bug Fixes

* **accelerators:** a shortcut in a tray popover binds to the popup that has the keyboard ([#619](https://github.com/sidorares/react-x11/issues/619)) ([7a5dc8d](https://github.com/sidorares/react-x11/commit/7a5dc8dcc4109696f63d78178d752eac065e953c)), closes [#616](https://github.com/sidorares/react-x11/issues/616)
* **anchor:** a tray popover opens on the display its item is on — the monitor came from one corner ([#624](https://github.com/sidorares/react-x11/issues/624)) ([26b1bb5](https://github.com/sidorares/react-x11/commit/26b1bb515f40ad97b93b33c96f189a034f1f410a))
* **cocoa:** the screen layout is re-read after startup, and the primary screen comes through ([#626](https://github.com/sidorares/react-x11/issues/626)) ([4e63c93](https://github.com/sidorares/react-x11/commit/4e63c93e462a6458a4cb7fc40753671642cb57f0))
* **keysyms:** charOf spells the legacy keysym blocks, so a non-Latin layout types at all ([#622](https://github.com/sidorares/react-x11/issues/622)) ([b00dd6f](https://github.com/sidorares/react-x11/commit/b00dd6fb77fdd8b1cf805ea5598748842e82f9b2)), closes [#574](https://github.com/sidorares/react-x11/issues/574)
* **wayland:** AltGr reaches level 3 again — `useModMapMods` says which of a key's symbols may name a virtual modifier ([#623](https://github.com/sidorares/react-x11/issues/623)) ([d26e8e6](https://github.com/sidorares/react-x11/commit/d26e8e6fec633a85ac54a1aecf9e2652f6fc4102)), closes [#576](https://github.com/sidorares/react-x11/issues/576)
* **wayland:** Caps Lock case-maps the keysym it chose, instead of looking for an uppercase sibling level ([#625](https://github.com/sidorares/react-x11/issues/625)) ([cec884e](https://github.com/sidorares/react-x11/commit/cec884e545ca165ff7ef8fa3082650964cedc5f5)), closes [#577](https://github.com/sidorares/react-x11/issues/577)
* **wayland:** the keypad takes its level from NumLock, not Shift — `implicitType` had no KEYPAD rung ([#621](https://github.com/sidorares/react-x11/issues/621)) ([837f55c](https://github.com/sidorares/react-x11/commit/837f55c4700c244709ed8a2a3c0734ae219ab2fa)), closes [#575](https://github.com/sidorares/react-x11/issues/575)

## [2.16.0](https://github.com/sidorares/react-x11/compare/v2.15.3...v2.16.0) (2026-09-17)


### Features

* **image:** symbols by name, SF Symbols on macOS and the icon theme on Linux, drawn in the text colour ([#613](https://github.com/sidorares/react-x11/issues/613)) ([b95d4f1](https://github.com/sidorares/react-x11/commit/b95d4f187a2681d7f0155ccb357a15a768bad254)), closes [#591](https://github.com/sidorares/react-x11/issues/591)
* **popup:** anchor a popup to a rect on the screen, and let it take the keyboard ([#607](https://github.com/sidorares/react-x11/issues/607)) ([2ec2f45](https://github.com/sidorares/react-x11/commit/2ec2f45e31006895bb456e49f279749bc80881d3)), closes [#590](https://github.com/sidorares/react-x11/issues/590)
* **settings:** createSettings, a store for what an app remembers between launches ([#609](https://github.com/sidorares/react-x11/issues/609)) ([95fd8c5](https://github.com/sidorares/react-x11/commit/95fd8c50802872544f1b3a1c5cf6f511b8e4f2ec)), closes [#592](https://github.com/sidorares/react-x11/issues/592)
* **slider:** thumbStyle, trackStyle and fillStyle, so a designed slider is the widget restyled ([#610](https://github.com/sidorares/react-x11/issues/610)) ([734a046](https://github.com/sidorares/react-x11/commit/734a046ec8f02b3570a017dbecf1d0190f5bf423)), closes [#593](https://github.com/sidorares/react-x11/issues/593)
* **style:** delay on a loop, so loops of one duration can move out of step ([#605](https://github.com/sidorares/react-x11/issues/605)) ([499c52e](https://github.com/sidorares/react-x11/commit/499c52e02ac1933061d7fce170f5b1189600902e)), closes [#589](https://github.com/sidorares/react-x11/issues/589)
* **style:** opacity, which fades a node and everything in it as one ([#601](https://github.com/sidorares/react-x11/issues/601)) ([057c6da](https://github.com/sidorares/react-x11/commit/057c6da9f990b30145e761ab3157be83e976161b)), closes [#587](https://github.com/sidorares/react-x11/issues/587)
* **text:** letterSpacing, fontVariantNumeric and fontFeatureSettings, so a number that changes can hold its width ([#604](https://github.com/sidorares/react-x11/issues/604)) ([ec6cd85](https://github.com/sidorares/react-x11/commit/ec6cd856f9dfaee62ad33b7d3ee33c928f10c11e)), closes [#588](https://github.com/sidorares/react-x11/issues/588)
* **tray:** settled on useTray and useDesktopCapability, so a tray-only app can wait for the answer ([#612](https://github.com/sidorares/react-x11/issues/612)) ([91ed146](https://github.com/sidorares/react-x11/commit/91ed146f09aa8ce623bc0b7f7ebc2e1a4edaec45)), closes [#594](https://github.com/sidorares/react-x11/issues/594)


### Bug Fixes

* **animation:** a layout animation in flow repaints what it moves, not the window ([#614](https://github.com/sidorares/react-x11/issues/614)) ([210545e](https://github.com/sidorares/react-x11/commit/210545eabdbd683eb10cd77d65018e47a65e248b)), closes [#603](https://github.com/sidorares/react-x11/issues/603)
* **cocoa:** a frame draws only into a buffer the WindowServer has let go of ([#615](https://github.com/sidorares/react-x11/issues/615)) ([27b6596](https://github.com/sidorares/react-x11/commit/27b65969058f0b9ec96d0384bf27656c22a457df))
* **cocoa:** keep the inspector's methods on the worker's console, so React's console.timeStamp does not throw on the first render ([#596](https://github.com/sidorares/react-x11/issues/596)) ([9e52895](https://github.com/sidorares/react-x11/commit/9e52895fce5457ea6d1126848121eb31509e48b1))
* **cocoa:** let the worker inherit node's flags, so --expose-gc does not crash the import of react-x11 ([#600](https://github.com/sidorares/react-x11/issues/600)) ([557e0c7](https://github.com/sidorares/react-x11/commit/557e0c75dce8756ace542853d2a5f7ccfbe50e6f))
* **theme:** a ThemeProvider above the windows hands them its palette, whatever renders them ([#595](https://github.com/sidorares/react-x11/issues/595)) ([5a6f3fc](https://github.com/sidorares/react-x11/commit/5a6f3fc4818f2ff3535ad6b7e8ec6ae2c4b2ec19)), closes [#584](https://github.com/sidorares/react-x11/issues/584)
* **tray:** a freedesktop tray click reports logical pixels, whichever unit its host sent ([#608](https://github.com/sidorares/react-x11/issues/608)) ([0369144](https://github.com/sidorares/react-x11/commit/0369144b86d081b405f90afadc633aa320438cc2))
* **window:** a size change on one axis reaches a window resized whole, while the other axis is auto ([#598](https://github.com/sidorares/react-x11/issues/598)) ([9efc9d9](https://github.com/sidorares/react-x11/commit/9efc9d9b78cd6ba48b813652a2eb4050be593d0a)), closes [#585](https://github.com/sidorares/react-x11/issues/585)
* **window:** an auto-sized window shrinks with its content, and a half-point size on Cocoa keeps it tracking ([#599](https://github.com/sidorares/react-x11/issues/599)) ([2e896a4](https://github.com/sidorares/react-x11/commit/2e896a414563eb6da363de115489f3a9526cc839)), closes [#586](https://github.com/sidorares/react-x11/issues/586)

## [2.15.3](https://github.com/sidorares/react-x11/compare/v2.15.2...v2.15.3) (2026-09-15)


### Bug Fixes

* **cocoa:** draw ntk Images in drawImage, so &lt;image src&gt; is not an empty box on macOS ([#582](https://github.com/sidorares/react-x11/issues/582)) ([f508cd9](https://github.com/sidorares/react-x11/commit/f508cd99ece269849c0b76c86c52c80257c08e18))

## [2.15.2](https://github.com/sidorares/react-x11/compare/v2.15.1...v2.15.2) (2026-09-15)


### Bug Fixes

* **wayland:** hand the GL device over at a batch boundary, so a surface's frame is in its texture when something reads it ([#579](https://github.com/sidorares/react-x11/issues/579)) ([1f209f0](https://github.com/sidorares/react-x11/commit/1f209f09c2b3fde4c5ee77258e9d71675b09aafd)), closes [#578](https://github.com/sidorares/react-x11/issues/578)

## [2.15.1](https://github.com/sidorares/react-x11/compare/v2.15.0...v2.15.1) (2026-09-14)


### Bug Fixes

* **wayland:** read libxkbcommon's `symbols[1]` group subscript, not only xkbcomp's `symbols[Group1]` — every printable key typed `1` ([#572](https://github.com/sidorares/react-x11/issues/572)) ([57572f0](https://github.com/sidorares/react-x11/commit/57572f0e7156a8a06cdcc1a50786d434111c44f3))

## [2.15.0](https://github.com/sidorares/react-x11/compare/v2.14.0...v2.15.0) (2026-09-14)


### Features

* **wayland:** ask KDE's server-decoration where xdg-decoration is missing ([#563](https://github.com/sidorares/react-x11/issues/563)) ([5092a3a](https://github.com/sidorares/react-x11/commit/5092a3a14dc2b91276ee8397559f1ceee2604244))
* **wayland:** notice a compositor that has stopped sending frame callbacks, and publish it as useWindowState().presenting ([#570](https://github.com/sidorares/react-x11/issues/570)) ([e944ccf](https://github.com/sidorares/react-x11/commit/e944ccf6073d27332ccc9bea24693a9abbc83fbf)), closes [#567](https://github.com/sidorares/react-x11/issues/567)


### Bug Fixes

* **glarea:** draw a still surface once, not again each time the display hands its buffer back — frameLoop 'demand' looped at display rate on macOS ([#561](https://github.com/sidorares/react-x11/issues/561)) ([b9f8887](https://github.com/sidorares/react-x11/commit/b9f8887412098fce58dc28e13ab2b2f10bb8649c))
* **wayland:** accept the flat rectangle list in fillRects ([#564](https://github.com/sidorares/react-x11/issues/564)) ([#568](https://github.com/sidorares/react-x11/issues/568)) ([9a4b289](https://github.com/sidorares/react-x11/commit/9a4b289b3f22109f9444b8edd07a004be6fd21cf))
* **wayland:** answer createSolidPicture, so drawGlyphs can be spelled the documented way ([#569](https://github.com/sidorares/react-x11/issues/569)) ([a73030c](https://github.com/sidorares/react-x11/commit/a73030ce2629416f2b28b993f746747f466f90d9)), closes [#565](https://github.com/sidorares/react-x11/issues/565)
* **wayland:** let an offscreen Surface's context be held and drawn through, not only used inside render() ([#566](https://github.com/sidorares/react-x11/issues/566)) ([#571](https://github.com/sidorares/react-x11/issues/571)) ([a07d8d5](https://github.com/sidorares/react-x11/commit/a07d8d5afa3eca6817c50349b02da80da96e7696))

## [2.14.0](https://github.com/sidorares/react-x11/compare/v2.13.0...v2.14.0) (2026-09-14)


### Features

* **wayland:** a native Wayland backend — GLES over dma-buf, xdg-shell, CSD, xkb input, on Node and Bun ([#548](https://github.com/sidorares/react-x11/issues/548)) ([1c87ba3](https://github.com/sidorares/react-x11/commit/1c87ba3b1c5a1028d48fe8024b9f082544205866))
* **wayland:** fall back to a card node when there is no render node ([#559](https://github.com/sidorares/react-x11/issues/559)) ([67c6c83](https://github.com/sidorares/react-x11/commit/67c6c8389748780cba9f938c42b0b72bce4226a2))


### Bug Fixes

* define suspendOnActiveViewTransition, which react-reconciler 0.34 calls on every transition commit ([#560](https://github.com/sidorares/react-x11/issues/560)) ([81d6681](https://github.com/sidorares/react-x11/commit/81d66811afeb3ffddd034f85560345c61d622bc0))
* **select:** a native menu near the window top stays open across unrelated re-renders ([#553](https://github.com/sidorares/react-x11/issues/553)) ([10bef75](https://github.com/sidorares/react-x11/commit/10bef75219f695daef1d1da126a9ca05841ae001)), closes [#552](https://github.com/sidorares/react-x11/issues/552)
* **wayland:** edge cases from running every example on Wayland ([#550](https://github.com/sidorares/react-x11/issues/550)) ([4a7b491](https://github.com/sidorares/react-x11/commit/4a7b4911b8c1ecd51e50cf3b496f62118b6baa2d))
* **wayland:** pass null for nullable protocol arguments, on @windowkit/wayland 3.1.1 ([#558](https://github.com/sidorares/react-x11/issues/558)) ([830dc8b](https://github.com/sidorares/react-x11/commit/830dc8b02ebee082b42eb655267e7fecba788fd2))

## [2.13.0](https://github.com/sidorares/react-x11/compare/v2.12.0...v2.13.0) (2026-09-12)


### Features

* **foreign:** refuse where there is no embedding; useSupports('embedding') asks first ([#543](https://github.com/sidorares/react-x11/issues/543)) ([c9e09cf](https://github.com/sidorares/react-x11/commit/c9e09cf8121c77e482f6a1098ee9b19806ac29b5)), closes [#531](https://github.com/sidorares/react-x11/issues/531)
* **glarea:** its children are 2D content drawn above the surface — a HUD over GL, on both backends ([#546](https://github.com/sidorares/react-x11/issues/546)) ([f1fc464](https://github.com/sidorares/react-x11/commit/f1fc4643d562006c4f4e7197154730db20c4e82b))
* **glarea:** the pointer over a surface is the tree's — presses, drags and clicks at the &lt;glarea&gt;, on both backends ([#545](https://github.com/sidorares/react-x11/issues/545)) ([8a01c36](https://github.com/sidorares/react-x11/commit/8a01c366dda6b81e8c919b681d52a33b689e0aab))


### Bug Fixes

* **deps:** take x11-dri 0.8 — ^0.7.0 stops short of it in 0.x semver ([#547](https://github.com/sidorares/react-x11/issues/547)) ([5e8159d](https://github.com/sidorares/react-x11/commit/5e8159d70b79d46714015f813b40be4254ab6ba3))

## [2.12.0](https://github.com/sidorares/react-x11/compare/v2.11.0...v2.12.0) (2026-09-11)


### Features

* **cocoa:** threaded mode, the app on a worker and AppKit on the main thread ([#542](https://github.com/sidorares/react-x11/issues/542)) ([23d84f7](https://github.com/sidorares/react-x11/commit/23d84f7f7beb3e7b888684a2bb1ec1588e338e07))
* **style:** a layout and a position of your own, run inside the pass ([#534](https://github.com/sidorares/react-x11/issues/534)) ([429163a](https://github.com/sidorares/react-x11/commit/429163ae63d1dbeb295f032de995cffce806020d))
* **style:** CSS grid, as CSS writes it ([#541](https://github.com/sidorares/react-x11/issues/541)) ([be0dc56](https://github.com/sidorares/react-x11/commit/be0dc56882516ad266fe30d626743d1cfc60d45f))
* **style:** sticky positioning ([#523](https://github.com/sidorares/react-x11/issues/523)) ([641fb56](https://github.com/sidorares/react-x11/commit/641fb56d795eefb014a3b1cceb62b71837be64fe))


### Bug Fixes

* **cocoa:** a &lt;glarea&gt; is placed at once, not animated into place ([#537](https://github.com/sidorares/react-x11/issues/537)) ([13ffb34](https://github.com/sidorares/react-x11/commit/13ffb349553698441573bd17e124d24b321a4ae3))
* **cocoa:** selecting text leaves the pasteboard alone ([#529](https://github.com/sidorares/react-x11/issues/529)) ([8b2d1bf](https://github.com/sidorares/react-x11/commit/8b2d1bf6ad17e58e45466ed8e5964571a0f2ae01))
* **examples:** the stress frame log survives a frame painted on layers only ([#540](https://github.com/sidorares/react-x11/issues/540)) ([77b68fe](https://github.com/sidorares/react-x11/commit/77b68fe96814a1201427d9092773bd7d894250bd))
* **paint:** a glyph's antialiased edge is not culled at a damage edge ([#527](https://github.com/sidorares/react-x11/issues/527)) ([852356d](https://github.com/sidorares/react-x11/commit/852356d7be1b4b64f16ead259666992be5e467b1))
* **paint:** a glyph's antialiased edge is not culled at a pane's edge ([#532](https://github.com/sidorares/react-x11/issues/532)) ([e309f8b](https://github.com/sidorares/react-x11/commit/e309f8bba150b0c53dfbaf66d2489eed9d7847e9))
* **scroll:** a scrollTo reaches rows added in the same commit ([#535](https://github.com/sidorares/react-x11/issues/535)) ([ceb95ea](https://github.com/sidorares/react-x11/commit/ceb95ea24d0390bc3bccf36121827a9d9de8f765))
* **scroll:** held sticky nodes no longer cost a pane its scroll blit ([#533](https://github.com/sidorares/react-x11/issues/533)) ([b7a14c0](https://github.com/sidorares/react-x11/commit/b7a14c076668da8bcb2f11dfd24eefcb6e28b6b3))
* **scroll:** hold a scrollTo made before the pane's first layout ([#528](https://github.com/sidorares/react-x11/issues/528)) ([d1cc286](https://github.com/sidorares/react-x11/commit/d1cc286072ff2ffd643983d48b1b6c89aba68d66))
* **scroll:** onScroll reports the offsets a layout pass moves ([#530](https://github.com/sidorares/react-x11/issues/530)) ([f222230](https://github.com/sidorares/react-x11/commit/f222230e1fe040e698f188910402cdbc0b20de6a))
* **scroll:** the blit follows RTL content ([#524](https://github.com/sidorares/react-x11/issues/524)) ([91e1d1c](https://github.com/sidorares/react-x11/commit/91e1d1c226ab881ac8ef92426195b8125ea955c8))

## [2.11.0](https://github.com/sidorares/react-x11/compare/v2.10.2...v2.11.0) (2026-09-10)


### Features

* **eyedropper:** a cocoa rung over NSColorSampler ([#520](https://github.com/sidorares/react-x11/issues/520)) ([0afeee8](https://github.com/sidorares/react-x11/commit/0afeee8246e32cc0f79b628b20c62c3695c05778))


### Bug Fixes

* **eyedropper:** the X11 rung needs a connection, not just an app ([#518](https://github.com/sidorares/react-x11/issues/518)) ([824d0c7](https://github.com/sidorares/react-x11/commit/824d0c7326a97ee70e22639a5c80438ee156dc18))
* **types:** declare `scale` on DrawnNode, and say which unit `abs` is in ([#519](https://github.com/sidorares/react-x11/issues/519)) ([951c742](https://github.com/sidorares/react-x11/commit/951c7421b9e323d75fc4aaa9c407ef25bd765fea))

## [2.10.2](https://github.com/sidorares/react-x11/compare/v2.10.1...v2.10.2) (2026-09-09)


### Bug Fixes

* **devtools:** raise the frame budget hook sources are read off ([#515](https://github.com/sidorares/react-x11/issues/515)) ([e80670d](https://github.com/sidorares/react-x11/commit/e80670d09b1b4cfeb57c3b7ecb054953ffeea996)), closes [#514](https://github.com/sidorares/react-x11/issues/514)

## [2.10.1](https://github.com/sidorares/react-x11/compare/v2.10.0...v2.10.1) (2026-09-08)


### Bug Fixes

* **select:** a caption is one line, elided rather than wrapped ([#512](https://github.com/sidorares/react-x11/issues/512)) ([d382232](https://github.com/sidorares/react-x11/commit/d382232cd5c7e1677e8111ec258864be3d662680))

## [2.9.2](https://github.com/sidorares/react-x11/compare/v2.9.1...v2.9.2) (2026-09-08)


### Bug Fixes

* **components:** a native control keeps AppKit's height in a taller box ([#511](https://github.com/sidorares/react-x11/issues/511)) ([78d527e](https://github.com/sidorares/react-x11/commit/78d527e3c4aa412d686d92b77120fe43da2e6586))

## [2.9.1](https://github.com/sidorares/react-x11/compare/v2.9.0...v2.9.1) (2026-09-08)


### Bug Fixes

* **cocoa:** load the native bridge without import.meta.url, which a SEA bundle lacks ([#506](https://github.com/sidorares/react-x11/issues/506)) ([0362b11](https://github.com/sidorares/react-x11/commit/0362b1139d0ee461c0d2cf63ceb862102c8188f0))

## [2.9.0](https://github.com/sidorares/react-x11/compare/v2.8.3...v2.9.0) (2026-09-07)


### Features

* **cocoa:** globalCompositeOperation on the 2d context, and a row memcpy for a surface composited at a translate ([#501](https://github.com/sidorares/react-x11/issues/501)) ([3941bcd](https://github.com/sidorares/react-x11/commit/3941bcd6e4e5cbb6696d392660faafd4ccfb2fbe)), closes [#498](https://github.com/sidorares/react-x11/issues/498)
* frame pacing — a CPU-time budget over a window's frames, opt-in per window, glarea or root, on both backends ([#497](https://github.com/sidorares/react-x11/issues/497)) ([7e95217](https://github.com/sidorares/react-x11/commit/7e95217f1e349f31d1125ccf4038400cb398ca29))

## [2.8.3](https://github.com/sidorares/react-x11/compare/v2.8.2...v2.8.3) (2026-09-07)


### Bug Fixes

* **cocoa:** a refused drop ends on the release — the drag session slides back nothing, instead of animating for a second first ([#495](https://github.com/sidorares/react-x11/issues/495)) ([853e75b](https://github.com/sidorares/react-x11/commit/853e75ba55f00a460c5cde04087a687e713b3584)), closes [#494](https://github.com/sidorares/react-x11/issues/494)

## [2.8.2](https://github.com/sidorares/react-x11/compare/v2.8.1...v2.8.2) (2026-09-07)


### Bug Fixes

* **cocoa:** a drag preview is transparent to the pointer, which is what lets the drop reach the window beneath it ([#492](https://github.com/sidorares/react-x11/issues/492)) ([ea8e57e](https://github.com/sidorares/react-x11/commit/ea8e57e7937b21b8107692fe275220d9a473c532))

## [2.8.1](https://github.com/sidorares/react-x11/compare/v2.8.0...v2.8.1) (2026-09-06)


### Bug Fixes

* **cocoa:** a drag preview popup is never a dragging destination, so the drop reaches the window beneath it ([#490](https://github.com/sidorares/react-x11/issues/490)) ([31a3368](https://github.com/sidorares/react-x11/commit/31a336807b1b8eddd6c01ebd69cebf1a4496da01)), closes [#488](https://github.com/sidorares/react-x11/issues/488)

## [2.8.0](https://github.com/sidorares/react-x11/compare/v2.7.0...v2.8.0) (2026-09-06)


### Features

* **cocoa:** layer promotion — the animated few on their own layers above the surface presenter ([#485](https://github.com/sidorares/react-x11/issues/485)) ([e45ecab](https://github.com/sidorares/react-x11/commit/e45ecab3ef0171608d9fa51e690684e180c508c1))


### Bug Fixes

* **cocoa:** a drag renders from the callback that reports it, so the preview follows the pointer ([#484](https://github.com/sidorares/react-x11/issues/484)) ([cb281ab](https://github.com/sidorares/react-x11/commit/cb281ab706475cbfd26d1c4357172f20b1969c19))

## [2.7.0](https://github.com/sidorares/react-x11/compare/v2.6.1...v2.7.0) (2026-09-06)


### Features

* a badge on the app's icon, attention on cocoa, the Dock menu, and the app's name and activation policy ([#475](https://github.com/sidorares/react-x11/issues/475)) ([0507f27](https://github.com/sidorares/react-x11/commit/0507f27583aa49dbe7d6379d3c293364b213e824))
* **cocoa:** activateWindow raises the app; survey the desktop-integration gaps ([#467](https://github.com/sidorares/react-x11/issues/467)) ([aca1966](https://github.com/sidorares/react-x11/commit/aca19662a371a8cfdcefeee4205bc24068ffb402))
* **cocoa:** Apple Events reach useAppOpen/useAppActivate; a quit request is the primary window's close request ([#473](https://github.com/sidorares/react-x11/issues/473)) ([5a68742](https://github.com/sidorares/react-x11/commit/5a687428bc94b33116175eae94383124588603dc))
* **cocoa:** drag and drop — NSDragging behind the same dropAccept/onDrag*/dragData props ([#479](https://github.com/sidorares/react-x11/issues/479)) ([d49b96d](https://github.com/sidorares/react-x11/commit/d49b96d53927120c077bb24d4585edb5ead04f8a))
* **cocoa:** native NSOpenPanel/NSSavePanel as the file dialog's top rung, a sheet on the window that asked ([#474](https://github.com/sidorares/react-x11/issues/474)) ([78c1a0a](https://github.com/sidorares/react-x11/commit/78c1a0a5db3e5ce67ee26c51e3125f99460fef6e))
* **cocoa:** transitions and loops run in the render server on the layer presenter; reduce motion from System Settings ([#472](https://github.com/sidorares/react-x11/issues/472)) ([82c2911](https://github.com/sidorares/react-x11/commit/82c29116466d7f02e247e50d84a8a943d9df4c37))
* **cocoa:** useTray() — an icon in the system tray over NSStatusItem ([#476](https://github.com/sidorares/react-x11/issues/476)) ([d1fb2e6](https://github.com/sidorares/react-x11/commit/d1fb2e6adb163174af6ce3d170075c730bec5be1))
* container queries — '[@container](https://github.com/container) [name] width &gt;= 400' style blocks ([#470](https://github.com/sidorares/react-x11/issues/470)) ([cee1d7a](https://github.com/sidorares/react-x11/commit/cee1d7a699ca43f5ceee48e76fe5aa9fe50af5b4))
* desktop notifications — notify() over the app's centre, the freedesktop daemon, osascript and notify-send ([#478](https://github.com/sidorares/react-x11/issues/478)) ([6f614c7](https://github.com/sidorares/react-x11/commit/6f614c75194a6699b1c7cb56c2687222b125fcfa))
* **examples:** an animation example, with a frame counter that reads 0 on the layer presenter ([#480](https://github.com/sidorares/react-x11/issues/480)) ([554a785](https://github.com/sidorares/react-x11/commit/554a7853b17d71ad8e9886c918052b71d34e4bdf))
* onLayout on every drawn element — the rect a layout pass produced ([#471](https://github.com/sidorares/react-x11/issues/471)) ([1894bae](https://github.com/sidorares/react-x11/commit/1894bae4928d9dca2aafdb7d3167a6fa70fb0c3b))
* permissions — status, request and the Settings pane; macOS TCC on the cocoa backend ([#477](https://github.com/sidorares/react-x11/issues/477)) ([00f32d2](https://github.com/sidorares/react-x11/commit/00f32d210e1e8d960e68d8a451930b64fdaffb58))
* the built-in palette follows the desktop's accent, and macOS names the ink on it ([#460](https://github.com/sidorares/react-x11/issues/460)) ([c9ce902](https://github.com/sidorares/react-x11/commit/c9ce9022947affb22d7a8b4df86b3639f68a9717))


### Bug Fixes

* **cocoa:** a width offer of zero is the min-content question, not an unbounded line ([#481](https://github.com/sidorares/react-x11/issues/481)) ([dd23af8](https://github.com/sidorares/react-x11/commit/dd23af83441ed6e0f8761dc8f92c359582b1be2c))

## [2.6.1](https://github.com/sidorares/react-x11/compare/v2.6.0...v2.6.1) (2026-09-04)


### Bug Fixes

* **cocoa:** each monitor publishes its own usable rect ([#453](https://github.com/sidorares/react-x11/issues/453)) ([#454](https://github.com/sidorares/react-x11/issues/454)) ([a29d81c](https://github.com/sidorares/react-x11/commit/a29d81c0ea32af7f9da8ee474f7e6065cd4e4e8f))


### Performance Improvements

* **cocoa:** a stroke of many subpaths goes out in chunks ([#456](https://github.com/sidorares/react-x11/issues/456)) ([#457](https://github.com/sidorares/react-x11/issues/457)) ([bf202a3](https://github.com/sidorares/react-x11/commit/bf202a3d69ccd8a6cffd156707f0ea5102c9d716))

## [2.6.0](https://github.com/sidorares/react-x11/compare/v2.5.0...v2.6.0) (2026-09-03)


### Features

* a `scale` prop zooms a subtree, CSS zoom semantics ([#449](https://github.com/sidorares/react-x11/issues/449)) ([#452](https://github.com/sidorares/react-x11/issues/452)) ([ecbb2e0](https://github.com/sidorares/react-x11/commit/ecbb2e08bf06b54acb8f922489013fe8e7ad7524))


### Bug Fixes

* **cocoa:** a pane present that names a retired buffer is dropped, not a crash ([#447](https://github.com/sidorares/react-x11/issues/447)) ([cd3f6ef](https://github.com/sidorares/react-x11/commit/cd3f6ef3062b4d746053af89ae2d0780aa051546))
* **cocoa:** a pane's frame gate folds a burst of geometry into one frame ([#446](https://github.com/sidorares/react-x11/issues/446)) ([b9d81a5](https://github.com/sidorares/react-x11/commit/b9d81a505cec14a562056ff72362987c4b98d7f4))
* **cocoa:** the layer presenter replays an element's paint override and re-rasters on bare-rect claims ([#448](https://github.com/sidorares/react-x11/issues/448)) ([b7fd7c8](https://github.com/sidorares/react-x11/commit/b7fd7c8d7f7de94022f82e9d49a713df6746f606))


### Performance Improvements

* **cocoa:** a bare-rect claim repaints only that part of a raster, and the element sees the pass ([#451](https://github.com/sidorares/react-x11/issues/451)) ([43e6796](https://github.com/sidorares/react-x11/commit/43e6796ce053280d1d86a65236a376b29c8f763e))
* **cocoa:** incremental content floors, a strip for tiny text, a frame timer between pump ticks ([#450](https://github.com/sidorares/react-x11/issues/450)) ([3093508](https://github.com/sidorares/react-x11/commit/3093508f41feeda91e47faabdc9d9c7c0cc322e6)), closes [#445](https://github.com/sidorares/react-x11/issues/445)
* **cocoa:** release on the flip, the display's frame rate, occlusion, the paint cache ([#444](https://github.com/sidorares/react-x11/issues/444)) ([60cb080](https://github.com/sidorares/react-x11/commit/60cb080ede93b934d992a18fb85edeb71a1b890f)), closes [#442](https://github.com/sidorares/react-x11/issues/442)
* **cocoa:** the frame clock, the resize loop and the large tree ([#441](https://github.com/sidorares/react-x11/issues/441)) ([b28023b](https://github.com/sidorares/react-x11/commit/b28023b4c5d447526723b840e754befe3d206f6b))

## [2.5.0](https://github.com/sidorares/react-x11/compare/v2.4.0...v2.5.0) (2026-09-03)


### Features

* **cocoa:** an offscreen Surface through react-x11/ntk ([#439](https://github.com/sidorares/react-x11/issues/439)) ([86fdcbe](https://github.com/sidorares/react-x11/commit/86fdcbeb257b61c5ae4fd5a5ae0c7316412dbbee))

## [2.4.0](https://github.com/sidorares/react-x11/compare/v2.3.1...v2.4.0) (2026-09-02)


### Features

* **cocoa:** the face and the ctx grow ntk's glyph-run seams ([#434](https://github.com/sidorares/react-x11/issues/434)) ([8d6019c](https://github.com/sidorares/react-x11/commit/8d6019c10cd71ec00f161f68efdb40badeedec3e))


### Bug Fixes

* **scroll-blit:** an element blit survives a rounded ancestor, and the cocoa swapchain keeps the band it moved ([#438](https://github.com/sidorares/react-x11/issues/438)) ([a067717](https://github.com/sidorares/react-x11/commit/a067717f7825aeb25bc5d9599c7f13232a65cc83))
* **selection:** a press and a drag land under the pointer, whatever the display scale ([#436](https://github.com/sidorares/react-x11/issues/436)) ([fc7bf42](https://github.com/sidorares/react-x11/commit/fc7bf4266ca79f902a2adea0a60e51a10fa9ea5f)), closes [#435](https://github.com/sidorares/react-x11/issues/435)

## [2.3.1](https://github.com/sidorares/react-x11/compare/v2.3.0...v2.3.1) (2026-09-02)


### Bug Fixes

* **types:** declare Node.scale and renderX11's scale, and say which rects are device ([#430](https://github.com/sidorares/react-x11/issues/430)) ([e4fb3f1](https://github.com/sidorares/react-x11/commit/e4fb3f12b78d904bc234930f8d62da0c0954870e))

## [2.3.0](https://github.com/sidorares/react-x11/compare/v2.2.1...v2.3.0) (2026-09-02)


### Features

* **examples:** a configure-to-order store page set in the fonts it ships ([#412](https://github.com/sidorares/react-x11/issues/412)) ([c2df804](https://github.com/sidorares/react-x11/commit/c2df804c1e857741da6a6912019e66a808bd6b37))
* **examples:** live window previews in the wm example ([#426](https://github.com/sidorares/react-x11/issues/426)) ([00f8cde](https://github.com/sidorares/react-x11/commit/00f8cdec94083b6cff10545451d8f892db7c3fbf))
* native macOS backend over Core Animation ([#429](https://github.com/sidorares/react-x11/issues/429)) ([d12c21a](https://github.com/sidorares/react-x11/commit/d12c21ade22483c4d40ae11111cd0f22a4b53407))


### Bug Fixes

* **bench:** a scenario's numbers no longer depend on what ran before it ([#422](https://github.com/sidorares/react-x11/issues/422)) ([8f23b46](https://github.com/sidorares/react-x11/commit/8f23b46a039768b78b6b125f3ccb29ca059bf0d5)), closes [#416](https://github.com/sidorares/react-x11/issues/416)
* **deps:** resolve x11 to 4.1.0 so Bun apps keep shared memory and direct GL ([#424](https://github.com/sidorares/react-x11/issues/424)) ([cbce93b](https://github.com/sidorares/react-x11/commit/cbce93b599233a8d7e655f1c50e17d9cfca4d6ff))

## [2.2.1](https://github.com/sidorares/react-x11/compare/v2.2.0...v2.2.1) (2026-08-27)


### Bug Fixes

* **styles:** an unknown theme token reports instead of taking the app down ([#420](https://github.com/sidorares/react-x11/issues/420)) ([b806a7c](https://github.com/sidorares/react-x11/commit/b806a7cf34f03facc2e18bca346211e02195bded))

## [2.2.0](https://github.com/sidorares/react-x11/compare/v2.1.4...v2.2.0) (2026-08-27)


### Features

* **bench:** price a composite by the taps behind it, not just its area ([#414](https://github.com/sidorares/react-x11/issues/414)) ([2aa2a51](https://github.com/sidorares/react-x11/commit/2aa2a516357417786fabe345dd68764cd5218e5e)), closes [#413](https://github.com/sidorares/react-x11/issues/413)
* **desktop:** an off switch for the bus-backed followers, and no blocking spawn before the first frame ([#418](https://github.com/sidorares/react-x11/issues/418)) ([1b17501](https://github.com/sidorares/react-x11/commit/1b175016c2f8410e4dde69d0790bf77dd6ac8973))


### Bug Fixes

* **text:** a trimmed label measures to a whole pixel ([#419](https://github.com/sidorares/react-x11/issues/419)) ([28986df](https://github.com/sidorares/react-x11/commit/28986df77860390ecd9aad7bfcecf46ed17dc53b)), closes [#411](https://github.com/sidorares/react-x11/issues/411)

## [2.1.4](https://github.com/sidorares/react-x11/compare/v2.1.3...v2.1.4) (2026-08-25)


### Bug Fixes

* **menu:** menus and the menu bar, measured against the platform's ([#409](https://github.com/sidorares/react-x11/issues/409)) ([d05b018](https://github.com/sidorares/react-x11/commit/d05b0184f84e9768f65fb352f897709fb84d8ef3))

## [2.1.3](https://github.com/sidorares/react-x11/compare/v2.1.2...v2.1.3) (2026-08-25)


### Bug Fixes

* **click-to-component:** climb to the owner that wrote the element ([#408](https://github.com/sidorares/react-x11/issues/408)) ([898df76](https://github.com/sidorares/react-x11/commit/898df7636d968e5219e33e92d756775408b02abb))


### Performance Improvements

* **scroll:** a pure scroll frame no longer re-walks the pane's content ([#406](https://github.com/sidorares/react-x11/issues/406)) ([3f14e53](https://github.com/sidorares/react-x11/commit/3f14e5318e2fd934c7a11d1de3d7ed2759c22c60)), closes [#405](https://github.com/sidorares/react-x11/issues/405)

## [2.1.2](https://github.com/sidorares/react-x11/compare/v2.1.1...v2.1.2) (2026-08-25)


### Performance Improvements

* **theme:** mounting a token-styled subtree no longer repaints the window ([#403](https://github.com/sidorares/react-x11/issues/403)) ([731cc2a](https://github.com/sidorares/react-x11/commit/731cc2a50f9604a0c290b19d9b4359a6a8fa245e)), closes [#402](https://github.com/sidorares/react-x11/issues/402)

## [2.1.1](https://github.com/sidorares/react-x11/compare/v2.1.0...v2.1.1) (2026-08-25)


### Performance Improvements

* **nodes:** amortize a commit's per-insert bookkeeping across the parent ([#399](https://github.com/sidorares/react-x11/issues/399)) ([4e030ef](https://github.com/sidorares/react-x11/commit/4e030ef4c4cfd0420f9b91e1f47f98c33cac6f52)), closes [#397](https://github.com/sidorares/react-x11/issues/397)
* **scroll:** a blitting viewport keeps a ledger of what changed inside it ([#401](https://github.com/sidorares/react-x11/issues/401)) ([522279d](https://github.com/sidorares/react-x11/commit/522279d82daa33ca98115de31d0c73c346bda31a)), closes [#398](https://github.com/sidorares/react-x11/issues/398)

## [2.1.0](https://github.com/sidorares/react-x11/compare/v2.0.1...v2.1.0) (2026-08-24)


### Features

* **examples:** San Francisco via fontconfig — the macOS lookalike setup ([#395](https://github.com/sidorares/react-x11/issues/395)) ([80781de](https://github.com/sidorares/react-x11/commit/80781debf827d878ae8d14fc2158c42978e0cd39))
* **gl:** ntk 8.4.0 — direct rendering on macOS via Apple-DRI ([#396](https://github.com/sidorares/react-x11/issues/396)) ([267fe30](https://github.com/sidorares/react-x11/commit/267fe30e7e0e3f24a2ecc9773e65cff11592db42))


### Bug Fixes

* **scale:** a server that is not describing hardware no longer answers the ladder ([#392](https://github.com/sidorares/react-x11/issues/392)) ([4bfc83c](https://github.com/sidorares/react-x11/commit/4bfc83ca697e1a65d26c8d7648e82d569ba681b9))

## [2.0.1](https://github.com/sidorares/react-x11/compare/v2.0.0...v2.0.1) (2026-08-24)


### Bug Fixes

* **focus:** a click into a field lights its ring, and a clicked widget stops hiding its focus ([#390](https://github.com/sidorares/react-x11/issues/390)) ([cc7cef7](https://github.com/sidorares/react-x11/commit/cc7cef7ed2478a67115f12f0102bcab16153f5f8))
* **screens:** select the work-area watch through ntk's root window ([#388](https://github.com/sidorares/react-x11/issues/388)) ([7892a70](https://github.com/sidorares/react-x11/commit/7892a707342801a780e4738232a3acb7ef8c05be))


### Performance Improvements

* **events:** stop asking for a cursor and a mask the window already has ([#389](https://github.com/sidorares/react-x11/issues/389)) ([1a0b480](https://github.com/sidorares/react-x11/commit/1a0b4801ac05d16f53ec844da70fb2d8a475658d))

## [2.0.0](https://github.com/sidorares/react-x11/compare/v1.2.0...v2.0.0) (2026-08-23)


### ⚠ BREAKING CHANGES

* `Tree`, `Calendar` and `DatePicker` are no longer exported from `react-x11`. They ship in `@react-x11/components`, which is where they have been since #338 and the tree/calendar work; core carried a second copy.
* **menus:** a menu item's `shortcut` is now a key binding rather than a caption. An application that also binds the same chord in its own `onKeyDown` will run the command twice unless that handler calls `preventDefault`, or the menu is given `accelerators={false}`.
* **deps:** ntk 8 ([#324](https://github.com/sidorares/react-x11/issues/324))
* the `<markdown>`, `<html>` and `<tex>` elements are removed — use `<Markdown>` and `<Formula>` from @react-x11/components. `react-x11/ntk` no longer re-exports `Yoga`: the layout engine is not ntk's any more, and an element never needs it (`measureContent` states its constraints in words, not yoga integers).
* **system:** the `WindowState` type is now the object `useWindowState()` returns. The union of _NET_WM_STATE names that `<window states>` takes is `WindowStateName`.
* **theme:** `dim` and `dimActive` are `textMuted` and `textMutedActive`. A theme that gave `background` a control fill distinct from the window's ground should move that colour to `surface`.
* **layout:** `flexShrink` defaults to 1 rather than yoga's 0, and every flex item carries a min-content floor on its container's main axis. A layout that relied on nothing shrinking now squeezes down to its content; write `flexShrink: 0` to keep it rigid. `flexShrink: 1` no longer means "this may shrink to nothing" for the `minWidth="auto"` window floor — that is now `minWidth: 0`, or an `overflow` that clips — and `overflow: 'scroll'` no longer injects `flexShrink: 1`, since it is the default.
* **events:** `useApp()` is typed as `NtkApp` rather than `unknown`, the same type `Root.app` already had — `lastInputTime(useApp())` does not compile otherwise. A call site that leant on the `unknown` needs its cast removed.
* **events:** the shortcut stays where the letters moved — keyboard layouts ([#279](https://github.com/sidorares/react-x11/issues/279))
* **popups:** `AnchorOptions.gap` and `AnchorOptions.flip` are gone from the declarations. Neither was ever read — `offset` is the gap, and the flip is unconditional — so nothing behaves differently, but TypeScript now says so. Popup placement is bounded by the monitor's work area rather than by the whole virtual screen, which moves menus and tooltips near a panel or a monitor seam.
* **events:** needs ntk >= 7.5.0. `ev.deltaX` and `ev.deltaY` are still pixels but are no longer multiples of 48 — a device that measures a scroll reports what it measured, so a handler that assumed whole notches sees fractions. The wheel is no longer a discrete event.
* **events:** `KeyboardEvent.key` and `.codepoint` are declared optional, which they always were at runtime — a function key carries neither, and now neither does a key an open composition took. TypeScript code that assigned `ev.key` to a `string` needs to narrow it.
* **extending:** `_canScroll(dx, dy)` is now `canScroll(dx, dy)` and `Node._paintContent(ctx)` is now `paintContent(ctx)`. A `Scrollable`'s content extent comes from `measureScrollContent()`, which returns `{ width, height }` including the end padding, where the private `_measureContent()` it replaces returned `{ right, bottom }` without it.
* **style:** the palette's new `direction` token defaults to the environment's locale, so an app run under an RTL locale now mirrors where it previously did not. Pin it with a ThemeProvider to keep the old behaviour.
* **style:** `color` and the font properties now reach descendants. A `<box style={{ color }}>` that previously affected nothing below it now sets the ink of every label inside it, and an `<Icon>` with no `color` follows the element around it rather than the palette. `<Icon>`'s own `size` still does not inherit and is still not `fontSize`.
* **types:** `DrawnNode.type` is now `DrawnNode.kind`. Nothing read it at runtime, since no node has ever had a `type` property, so only TypeScript callers are affected and the fix is the rename.
* **theme:** text that names no `fontSize` now takes the palette's rather than a constant 14, so an app whose theme sets `fontSize` gets the size it asked for in every unstyled `<text>`, `<textinput>` and widget label. `MenuBar`, `ContextMenu` and `Table` are unaffected: they take an explicit `fontSize` or `rowHeight`, because they size themselves before there is anywhere to measure in.
* **elements:** scrolling is a style, not an element ([#233](https://github.com/sidorares/react-x11/issues/233))
* **menu:** menu items use dbusmenu's vocabulary. `separator: true` is now `type: 'separator'`, `disabled: true` is `enabled: false`, `checked` is `toggleType: 'checkmark'` with `toggleState: 0 | 1 | -1`, and `shortcut` is `[['Control', 'S']]` rather than `'Ctrl+S'`.
* **window:** omitting `width`/`height` on a `<window>` no longer means 800x800 — it means `'auto'`, and the window is sized from its content. Pass the numbers to keep a fixed size.
* requires ntk >= 7. The frame rate a window runs at, the meaning of `frameLatency`, and the traced `fenceMs` field all change with it.
* **controls:** the theme token `borderActive` is now `borderFocus`. It was always the border of a *focused* control, and `:active` is the pressed state — keeping both spellings next to the new `accentActive` / `surfaceActive` / `dimActive` would have been actively misleading.
* render and unmountComponentAtNode are removed. Build a root with createRoot, then call render on it and await its unmount.
* `Checkbox`, `Switch`, `RadioGroup`, `Select` and `Slider` pass their `onChange` a single change event instead of `(value, event)`. Migration is `onChange={setX}` to `onChange={(ev) => setX(ev.value)}`.
* `<textinput onChange>` and `<textarea onChange>` receive a synthetic event instead of the new string, and `onSubmit` receives one instead of `(text, ev)`. Migration is `(text) => …` to `(ev) => …ev.target.value`.
* `createRoot(app)` is now `createRoot({ app })`; the old form throws an error naming the new one. `unmount` returns a Promise and closes a connection the root opened.
* `SelectThemeProvider` is deleted — use `ThemeProvider`, which it aliased. `ThemeProvider` now renders a box that was not there before; pass `style` to change how it lays out.
* requires ntk 4. A markdown fence tagged mermaid renders as a code block rather than a diagram.
* style is the only style channel ([#68](https://github.com/sidorares/react-x11/issues/68))

### Features

* &lt;scrollview&gt; scrolls on both axes ([#77](https://github.com/sidorares/react-x11/issues/77)) ([3b5fc71](https://github.com/sidorares/react-x11/commit/3b5fc71c2c3fed1cd135f682fca0266d52a16681))
* &lt;textinput onChange&gt; passes a synthetic event, and controls take a `name` ([#142](https://github.com/sidorares/react-x11/issues/142)) ([fdc7284](https://github.com/sidorares/react-x11/commit/fdc72841d3a580fbf7adb7925cf002643849b036))
* **3d:** a shader renderer for the direct backend ([#235](https://github.com/sidorares/react-x11/issues/235)) ([9f83f55](https://github.com/sidorares/react-x11/commit/9f83f55c654edfc7110ea07d89a35e445f234742))
* **3d:** points, lines, instances and useFrame ([#236](https://github.com/sidorares/react-x11/issues/236)) ([3f6d214](https://github.com/sidorares/react-x11/commit/3f6d214fc122fd6724e4d90895d57f58ad6eb382))
* **3d:** post-processing — &lt;effectComposer&gt; and a pass graph ([#237](https://github.com/sidorares/react-x11/issues/237)) ([9e00bb1](https://github.com/sidorares/react-x11/commit/9e00bb1b589cedf9fd382361b53ab7934706245f))
* a dialog the window manager knows belongs to its parent ([#143](https://github.com/sidorares/react-x11/issues/143)) ([03b0ece](https://github.com/sidorares/react-x11/commit/03b0ece213761cc4ca49e99d5b45548f43d41dc6)), closes [#130](https://github.com/sidorares/react-x11/issues/130)
* a right-click edit menu for &lt;textinput&gt; and &lt;textarea&gt; ([#90](https://github.com/sidorares/react-x11/issues/90)) ([2625308](https://github.com/sidorares/react-x11/commit/2625308473d716a6a6b8be840fcc0a7faba1da2c))
* a stress app to poke at by hand, and the bugs it found ([#104](https://github.com/sidorares/react-x11/issues/104)) ([8c3bac5](https://github.com/sidorares/react-x11/commit/8c3bac5b6ac9ca38a5ada6052fea281af636ef15))
* **a11y:** a focus ring, a keyboard-operable scrollview, and hitSlop ([#176](https://github.com/sidorares/react-x11/issues/176)) ([dd636b5](https://github.com/sidorares/react-x11/commit/dd636b58b9ebe89ad6a95b3c8eebbbb3cf0eae32))
* **a11y:** AT-SPI in core — screen readers see the tree ([#231](https://github.com/sidorares/react-x11/issues/231)) ([3a3d3cf](https://github.com/sidorares/react-x11/commit/3a3d3cf7ec02de7abe9d8682c9a932cded8b09d7))
* **a11y:** the accent is not the character — a preedit a screen reader can tell from its commit ([#281](https://github.com/sidorares/react-x11/issues/281)) ([98a4cba](https://github.com/sidorares/react-x11/commit/98a4cbae2793423df336ed73b6a4903866e75d42))
* **a11y:** the editor somebody else wrote, read by the paths ours is ([#288](https://github.com/sidorares/react-x11/issues/288)) ([37d3505](https://github.com/sidorares/react-x11/commit/37d35058a393a3f2eba38c95d9a2dab60d3e836c)), closes [#257](https://github.com/sidorares/react-x11/issues/257)
* **appearance:** follow the desktop's light/dark, accent, contrast and motion ([#213](https://github.com/sidorares/react-x11/issues/213)) ([8d65982](https://github.com/sidorares/react-x11/commit/8d6598223acb5fa18247fe72db16259e7670ba45))
* **bench:** protocol-efficiency analyzer, hover scenario, CI gate ([#380](https://github.com/sidorares/react-x11/issues/380)) ([9404209](https://github.com/sidorares/react-x11/commit/9404209f3fe7d85adb85fb28f8b90784df5c9f31))
* **button:** outline and ghost variants, a small size, and the ink reaches element children ([#376](https://github.com/sidorares/react-x11/issues/376)) ([315619d](https://github.com/sidorares/react-x11/commit/315619db4383a5bd59a704bd481056df15990b6d)), closes [#369](https://github.com/sidorares/react-x11/issues/369)
* **canvas:** DrawInfo carries the node's origin, so putImageData can land in the node ([#372](https://github.com/sidorares/react-x11/issues/372)) ([63acae5](https://github.com/sidorares/react-x11/commit/63acae5d78c71bc155b417758accbc53fa6db34c)), closes [#366](https://github.com/sidorares/react-x11/issues/366)
* **clipboard:** grey Paste when there is nothing to paste ([#172](https://github.com/sidorares/react-x11/issues/172)) ([8561fb8](https://github.com/sidorares/react-x11/commit/8561fb8839509a017c6a066866b2f441fabc7a7d)), closes [#164](https://github.com/sidorares/react-x11/issues/164)
* **clipboard:** useClipboard(), over the vocabulary drag and drop already had ([#171](https://github.com/sidorares/react-x11/issues/171)) ([66da92d](https://github.com/sidorares/react-x11/commit/66da92d886f6f9649b0b0d9a89ac63e5bfa74ce5)), closes [#164](https://github.com/sidorares/react-x11/issues/164)
* component queries and in-process DevTools inspection in react-x11/test ([#155](https://github.com/sidorares/react-x11/issues/155)) ([bb45f81](https://github.com/sidorares/react-x11/commit/bb45f81210b39866f3caff60fa32369a7e465893))
* **components:** a date picker — one date, a range, and days you can block ([#229](https://github.com/sidorares/react-x11/issues/229)) ([a937436](https://github.com/sidorares/react-x11/commit/a93743665d8773a9ccb58ba0e26041e7d0475306))
* **components:** a menu bar too narrow for its titles grows a chevron ([#246](https://github.com/sidorares/react-x11/issues/246)) ([87e54f8](https://github.com/sidorares/react-x11/commit/87e54f82fca90796ea19e8d546a5b59041efbda5)), closes [#241](https://github.com/sidorares/react-x11/issues/241)
* **components:** a password field that scribbles instead of counting ([#230](https://github.com/sidorares/react-x11/issues/230)) ([25960dc](https://github.com/sidorares/react-x11/commit/25960dc06f8c420ddf6767dcd628f0c427b5f974))
* **components:** a system icon set, and `<canvas mono>` to draw it ([#242](https://github.com/sidorares/react-x11/issues/242)) ([5502658](https://github.com/sidorares/react-x11/commit/550265895cb972286cdcdf2ce710dec90eefd263))
* **controls:** answer the press, not just the release ([#178](https://github.com/sidorares/react-x11/issues/178)) ([70d0bbe](https://github.com/sidorares/react-x11/commit/70d0bbe7d068aa9b569c33894489b0c4f398a46e))
* createRoot takes options, and owns the connection it opened ([#133](https://github.com/sidorares/react-x11/issues/133)) ([1ead87b](https://github.com/sidorares/react-x11/commit/1ead87b37bf8f344faa1c99f3854bb2021f69e5a)), closes [#114](https://github.com/sidorares/react-x11/issues/114)
* **dbus:** lazy, shared, never-throwing `useSessionBus()` / `useSystemBus()` ([#209](https://github.com/sidorares/react-x11/issues/209)) ([71208d9](https://github.com/sidorares/react-x11/commit/71208d9484c86ed6d6e8fe8d49e8ee74aafd8f77))
* **debug:** report the frame fence, and a live-server frame bench ([#185](https://github.com/sidorares/react-x11/issues/185)) ([ad6ff9a](https://github.com/sidorares/react-x11/commit/ad6ff9a76c83b67872805f14e2affc348af06333))
* **desktop:** myapp:// links open the app that is already running ([#234](https://github.com/sidorares/react-x11/issues/234)) ([44f284f](https://github.com/sidorares/react-x11/commit/44f284f18b1893feabdc72c2b06bdaf251136c8a)), closes [#173](https://github.com/sidorares/react-x11/issues/173)
* **desktop:** tell the launcher the app has started ([#179](https://github.com/sidorares/react-x11/issues/179)) ([ea97f82](https://github.com/sidorares/react-x11/commit/ea97f8292650ce2de9cfc2b88bbbb3c8e041a757))
* **devtools:** the overlays, the picker and the style editor a backend asks its host for ([#293](https://github.com/sidorares/react-x11/issues/293)) ([895b7ed](https://github.com/sidorares/react-x11/commit/895b7ed2adf9f3ad6429e383ce7a42c327bada7b))
* **dnd:** drag sources — in-app drags and XDND out ([#126](https://github.com/sidorares/react-x11/issues/126) phases 2+3) ([#165](https://github.com/sidorares/react-x11/issues/165)) ([2e38151](https://github.com/sidorares/react-x11/commit/2e38151b058076d64d33fff8735b53cccfce8d62))
* **dnd:** hand a drop the choices an asking source is offering ([#170](https://github.com/sidorares/react-x11/issues/170)) ([c4b27cc](https://github.com/sidorares/react-x11/commit/c4b27ccfc5a486949640b549230c1a13f7b90cf6)), closes [#126](https://github.com/sidorares/react-x11/issues/126)
* **dnd:** scroll a scrollview when a drag rests near its edge ([#169](https://github.com/sidorares/react-x11/issues/169)) ([6a75fce](https://github.com/sidorares/react-x11/commit/6a75fce422f56493df4c03a7d7270f98348f9f01)), closes [#126](https://github.com/sidorares/react-x11/issues/126)
* **dnd:** XDND drop target — accept drags from other X11 applications ([#162](https://github.com/sidorares/react-x11/issues/162)) ([d9788f5](https://github.com/sidorares/react-x11/commit/d9788f53faf5df00de4669c4f552c768901a6127))
* **elements:** another process's window, in the layout — &lt;foreign&gt; ([#277](https://github.com/sidorares/react-x11/issues/277)) ([4b25a26](https://github.com/sidorares/react-x11/commit/4b25a26535925729bb78aaf00a30b8f0b29e578d)), closes [#269](https://github.com/sidorares/react-x11/issues/269)
* **elements:** scrolling is a style, not an element ([#233](https://github.com/sidorares/react-x11/issues/233)) ([6593220](https://github.com/sidorares/react-x11/commit/659322098906db108eb6dbe6981b7625c46bfab9))
* **elements:** the text a reader can take — selection across a document ([#291](https://github.com/sidorares/react-x11/issues/291)) ([8d79413](https://github.com/sidorares/react-x11/commit/8d794134ba7995ceafeac5407c522ff9853f6e27))
* **events:** an `unstable_onAttention` event — the pointer is heading here (ntk[#37](https://github.com/sidorares/react-x11/issues/37)) ([#385](https://github.com/sidorares/react-x11/issues/385)) ([c2c0af1](https://github.com/sidorares/react-x11/commit/c2c0af166869adff8bbf6425bd8ba5bac507ec78))
* **events:** Space and Enter press what a click would press ([#336](https://github.com/sidorares/react-x11/issues/336)) ([58cd228](https://github.com/sidorares/react-x11/commit/58cd2286adc28399dbac5903bda1491bb5664134)), closes [#329](https://github.com/sidorares/react-x11/issues/329)
* **events:** the accent and the letter are one character — dead keys, Compose, and a preedit ([#276](https://github.com/sidorares/react-x11/issues/276)) ([af24146](https://github.com/sidorares/react-x11/commit/af241467eb5ab0c1d191fffa5715e5cc40fc8898))
* **events:** the modifier the user held is the modifier the handler reads — altKey and metaKey ([#286](https://github.com/sidorares/react-x11/issues/286)) ([76acf4e](https://github.com/sidorares/react-x11/commit/76acf4ea37923da84ab605af905d3c33a503065d)), closes [#284](https://github.com/sidorares/react-x11/issues/284)
* **events:** the protocol arrives at the window that speaks it — &lt;window onClientMessage&gt; ([#282](https://github.com/sidorares/react-x11/issues/282)) ([5d2966c](https://github.com/sidorares/react-x11/commit/5d2966c6555bab1f55612c3e867074536b499a99))
* **events:** the scroll is the distance the device measured ([#278](https://github.com/sidorares/react-x11/issues/278)) ([3924938](https://github.com/sidorares/react-x11/commit/39249386105f646b2c326ca5292b631fbf9cf38e))
* **events:** the shortcut stays where the letters moved — keyboard layouts ([#279](https://github.com/sidorares/react-x11/issues/279)) ([d5dd9b1](https://github.com/sidorares/react-x11/commit/d5dd9b14ed9db54353494f52d19615c174bbc1b8))
* **examples:** a countdown timer, and the half of an app that is not drawing ([#343](https://github.com/sidorares/react-x11/issues/343)) ([ac68467](https://github.com/sidorares/react-x11/commit/ac68467cfda49d66a51519426bd5d537b2d80e15))
* **examples:** a file browser, and the desktop it has to talk to ([#339](https://github.com/sidorares/react-x11/issues/339)) ([15156c9](https://github.com/sidorares/react-x11/commit/15156c9809828d3a339801a1bbf183d89d07aba5))
* **examples:** a font explorer — which face you actually get, and what it measures ([#344](https://github.com/sidorares/react-x11/issues/344)) ([69cf112](https://github.com/sidorares/react-x11/commit/69cf112d95f9f8a4b5f1f41601a53332bca1987b))
* **examples:** a model viewer, and what geometry costs on the wire ([#349](https://github.com/sidorares/react-x11/issues/349)) ([f95d223](https://github.com/sidorares/react-x11/commit/f95d223f6879d94a9f95470ea1cd6a5afe160a8a))
* **examples:** a preferences window, and what mirroring actually costs ([#340](https://github.com/sidorares/react-x11/issues/340)) ([fb88575](https://github.com/sidorares/react-x11/commit/fb885750b81208c64de573c9302f11b7b9c686d6))
* **examples:** a process monitor, and an input that stays responsive ([#335](https://github.com/sidorares/react-x11/issues/335)) ([b1abf31](https://github.com/sidorares/react-x11/commit/b1abf31687a19ef1b4c4a184291c5aac07d187cd))
* **examples:** a reparenting window manager, frames and all ([#82](https://github.com/sidorares/react-x11/issues/82)) ([390b151](https://github.com/sidorares/react-x11/commit/390b15169aa1b290154d8dcafdba54d573c8e456))
* **examples:** a variable-font lab, built from whatever axes a file has ([#224](https://github.com/sidorares/react-x11/issues/224)) ([9dc5d8b](https://github.com/sidorares/react-x11/commit/9dc5d8ba06ca6db014b0a620f36cba24e6ddd116))
* **examples:** GitHub, macOS and Windows demo themes, and a size query ([#79](https://github.com/sidorares/react-x11/issues/79)) ([adb10ab](https://github.com/sidorares/react-x11/commit/adb10abb77e7b35de2ce37ad34edcd9543b38758))
* **examples:** priority, Suspense, optimistic state, Activity and boundaries, in one window ([#216](https://github.com/sidorares/react-x11/issues/216)) ([88c0c12](https://github.com/sidorares/react-x11/commit/88c0c120800da603fcd5986ad34f255596e194d5))
* **examples:** scope the glyph path to the specimen, not the app ([#227](https://github.com/sidorares/react-x11/issues/227)) ([f754360](https://github.com/sidorares/react-x11/commit/f7543603883caeeaad8acb6a631d5915d0878580))
* **examples:** the React features doing their actual job — a chat client ([#325](https://github.com/sidorares/react-x11/issues/325)) ([24ec07b](https://github.com/sidorares/react-x11/commit/24ec07b39e2abcab0364f38c5a44c361fefdbccf))
* **extending:** a size the element decides — measureContent ([#265](https://github.com/sidorares/react-x11/issues/265)) ([6f792d5](https://github.com/sidorares/react-x11/commit/6f792d54f30df6a572c3acfe8acb5046b4474036)), closes [#250](https://github.com/sidorares/react-x11/issues/250)
* **extending:** behaviour the element decides — default actions ([#266](https://github.com/sidorares/react-x11/issues/266)) ([037a75d](https://github.com/sidorares/react-x11/commit/037a75d9a0ee0697bffb03df6061a0a30ae14875)), closes [#251](https://github.com/sidorares/react-x11/issues/251)
* **extending:** pixels that scroll — the wheel chain as public protocol ([#274](https://github.com/sidorares/react-x11/issues/274)) ([e885ca8](https://github.com/sidorares/react-x11/commit/e885ca81a72c28b591d0bce9598689a091501517)), closes [#253](https://github.com/sidorares/react-x11/issues/253)
* **extending:** the blit an element with a viewport of its own can ask for ([#307](https://github.com/sidorares/react-x11/issues/307)) ([e1dfea3](https://github.com/sidorares/react-x11/commit/e1dfea32ee56a84f46374520e10ca58778c657e4))
* **extending:** the box and the type an element draws in — contentBox and resolvedTextStyle ([#268](https://github.com/sidorares/react-x11/issues/268)) ([95c2531](https://github.com/sidorares/react-x11/commit/95c25318367b03c537f05f8b965c37d07d6d6af1)), closes [#254](https://github.com/sidorares/react-x11/issues/254)
* **extending:** the furniture an element blit keeps beside it ([#310](https://github.com/sidorares/react-x11/issues/310)) ([cefbf44](https://github.com/sidorares/react-x11/commit/cefbf44cc978719b54fd625b4bd270695acea6ba))
* **extending:** the menu a field opens is the menu an element can open — openEditMenu ([#289](https://github.com/sidorares/react-x11/issues/289)) ([b98d520](https://github.com/sidorares/react-x11/commit/b98d520cad69c1433d07473370687ba9ca9312ad))
* **extending:** the rect a pass is painting, and the commit claim an element makes itself ([#305](https://github.com/sidorares/react-x11/issues/305)) ([43b6d58](https://github.com/sidorares/react-x11/commit/43b6d58cea993b30323ead8bfdcfac2fdc2675f9))
* **extending:** the scene a registered element describes to a screen reader ([#308](https://github.com/sidorares/react-x11/issues/308)) ([5f055db](https://github.com/sidorares/react-x11/commit/5f055db630abeeab5aca4a21d2d5daf783eeab90)), closes [#304](https://github.com/sidorares/react-x11/issues/304)
* **extending:** the wheel and the hover a registered element can answer ([#306](https://github.com/sidorares/react-x11/issues/306)) ([d7dab0d](https://github.com/sidorares/react-x11/commit/d7dab0d70189f9cec4ea80dbe6d6e38c523370e1))
* **eyedropper:** pickScreenColor() / useEyedropper() — sample a colour from the screen ([#360](https://github.com/sidorares/react-x11/issues/360)) ([#377](https://github.com/sidorares/react-x11/issues/377)) ([ed2720b](https://github.com/sidorares/react-x11/commit/ed2720b32b52c4e8fb23f17b105bba7fbb9f7f08))
* **filedialog:** open, save and pick a folder, on whatever the machine has ([#210](https://github.com/sidorares/react-x11/issues/210)) ([b73eff0](https://github.com/sidorares/react-x11/commit/b73eff0b5021fea4289d931196a80e9b0dd38796))
* **focus:** focus follows visibility, so a hidden subtree stops taking keys ([#323](https://github.com/sidorares/react-x11/issues/323)) ([530fca2](https://github.com/sidorares/react-x11/commit/530fca2e45748085a7007f264f2db39d9ced36a5))
* **fonts:** openFont, loadFont and useFont — a font file the app opens itself ([#346](https://github.com/sidorares/react-x11/issues/346)) ([#347](https://github.com/sidorares/react-x11/issues/347)) ([eefb71e](https://github.com/sidorares/react-x11/commit/eefb71e3d188434f24dfbbe4031a1e2333ab315b))
* **frame:** &lt;Frame&gt; — a module in its own process, its window in yours ([#359](https://github.com/sidorares/react-x11/issues/359)) ([91e8fd8](https://github.com/sidorares/react-x11/commit/91e8fd8a64de758263489e7d89113e884a7287cd))
* **glarea:** render something useful when the server has no GL ([#200](https://github.com/sidorares/react-x11/issues/200)) ([2390946](https://github.com/sidorares/react-x11/commit/2390946fa7d001174c645ddf153af34e41a42673))
* **image:** accept in-memory pixels, and an existing Picture/Drawable id ([#373](https://github.com/sidorares/react-x11/issues/373)) ([5decad7](https://github.com/sidorares/react-x11/commit/5decad752ed66e5c0de703cfeb7de6fc7499e061)), closes [#367](https://github.com/sidorares/react-x11/issues/367)
* **layout:** everything shrinks, and nothing shrinks below what it needs ([#249](https://github.com/sidorares/react-x11/issues/249)) ([#292](https://github.com/sidorares/react-x11/issues/292)) ([b0ead04](https://github.com/sidorares/react-x11/commit/b0ead04d70f04f7739d1470048eb82ee5bd35917))
* **menu:** hand the menu bar to the desktop's global menu ([#232](https://github.com/sidorares/react-x11/issues/232)) ([7b07710](https://github.com/sidorares/react-x11/commit/7b077107b09339edf2c56d2a6090a12cacfefd7c))
* **menus:** a shortcut a menu draws is a shortcut it answers ([#351](https://github.com/sidorares/react-x11/issues/351)) ([#355](https://github.com/sidorares/react-x11/issues/355)) ([23865f5](https://github.com/sidorares/react-x11/commit/23865f534a122872da40741f047fde758b1ebff3))
* move to ntk 7, where the display sets the frame rate ([#221](https://github.com/sidorares/react-x11/issues/221)) ([f4f14df](https://github.com/sidorares/react-x11/commit/f4f14df4f67b789949161427e672790041a71e55))
* ntk 4, so a mermaid fence is a code block ([#107](https://github.com/sidorares/react-x11/issues/107)) ([30fa827](https://github.com/sidorares/react-x11/commit/30fa827a00cc20bb1324e5a54e89577a9392f645))
* own the layout engine, drop the document elements ([#315](https://github.com/sidorares/react-x11/issues/315)) ([02646d4](https://github.com/sidorares/react-x11/commit/02646d44e3d59d391d1df692e8d4ef5ca102334b))
* paint a discrete input's response from its handler, not the next frame ([#153](https://github.com/sidorares/react-x11/issues/153)) ([5fe669c](https://github.com/sidorares/react-x11/commit/5fe669c0ada56a6de5e0402e2335d6d23ce4d905))
* **popups:** a popup at the caret, sized by its own rows — anchor and at ([#280](https://github.com/sidorares/react-x11/issues/280)) ([3b3691a](https://github.com/sidorares/react-x11/commit/3b3691a549ba81968cf4fe13000057d2b52e307a))
* **popups:** rounded menus, tooltips with arrows, and the tokens for both ([#215](https://github.com/sidorares/react-x11/issues/215)) ([382f815](https://github.com/sidorares/react-x11/commit/382f815ab72a544376924e9a8defb27d9a8fbeb3))
* **refresh:** productize the hot-reload example pattern into react-x11/refresh ([#321](https://github.com/sidorares/react-x11/issues/321)) ([8c52235](https://github.com/sidorares/react-x11/commit/8c52235a2096710fa3fe09da5d8f132dd2e795f3))
* registerElement() and the subpath exports a third-party element needs ([#158](https://github.com/sidorares/react-x11/issues/158)) ([f6e7cb1](https://github.com/sidorares/react-x11/commit/f6e7cb1c463796cd33f4fc74e127daaf55f98825)), closes [#125](https://github.com/sidorares/react-x11/issues/125)
* **registry:** a re-registration policy for hot reload — the same definition does not throw ([#322](https://github.com/sidorares/react-x11/issues/322)) ([6f4bbcf](https://github.com/sidorares/react-x11/commit/6f4bbcf454cb65c1534872cfb4bc20fd28b618af)), closes [#318](https://github.com/sidorares/react-x11/issues/318)
* remove Tree, Calendar, DatePicker, Canvas3D and the scene graph ([#379](https://github.com/sidorares/react-x11/issues/379)) ([663e4c0](https://github.com/sidorares/react-x11/commit/663e4c0712477acde3b8b0fb1899317efc99995f))
* retire the legacy render()/unmountComponentAtNode() pair ([#159](https://github.com/sidorares/react-x11/issues/159)) ([f09d284](https://github.com/sidorares/react-x11/commit/f09d28436c51dcf08508045d0e825fed814ad297)), closes [#114](https://github.com/sidorares/react-x11/issues/114)
* runtime diagnostics — protocol tracer, paint flashing, invalidation reasons ([#137](https://github.com/sidorares/react-x11/issues/137)) ([d4b5d98](https://github.com/sidorares/react-x11/commit/d4b5d9826ed6c3fdb1a279d28d04c37cf9ad0079))
* **scale:** a display scale model — apps write logical pixels, 'auto' resolves the factor from the connection ([#378](https://github.com/sidorares/react-x11/issues/378)) ([aba5b63](https://github.com/sidorares/react-x11/commit/aba5b63d6e6f726f24186dd14d5b3ea9b6d2fa8a)), closes [#116](https://github.com/sidorares/react-x11/issues/116)
* ship a supported react-x11/test entry point ([#144](https://github.com/sidorares/react-x11/issues/144)) ([a19f55c](https://github.com/sidorares/react-x11/commit/a19f55c32cfcc936b99402e87bc71c7829f77122)), closes [#123](https://github.com/sidorares/react-x11/issues/123)
* style is the only style channel ([#68](https://github.com/sidorares/react-x11/issues/68)) ([754c373](https://github.com/sidorares/react-x11/commit/754c373dad8dab7ccdcd5bc03ebda4896287f1ad))
* style transitions, and a Switch thumb that slides ([#70](https://github.com/sidorares/react-x11/issues/70)) ([37eaa71](https://github.com/sidorares/react-x11/commit/37eaa71b8ecbe44780aaa5f3981ec46c767d6af3))
* **style:** per-side borders — borderLeftWidth and friends ([#262](https://github.com/sidorares/react-x11/issues/262)) ([#263](https://github.com/sidorares/react-x11/issues/263)) ([f95c24b](https://github.com/sidorares/react-x11/commit/f95c24b01c9c0c4e5aa0c67841a49fd3e700fa61))
* **styles:** a looping animation, and the indeterminate bar it was for ([#352](https://github.com/sidorares/react-x11/issues/352)) ([#356](https://github.com/sidorares/react-x11/issues/356)) ([fcb7f25](https://github.com/sidorares/react-x11/commit/fcb7f256074be4ca3b46c12203ae0cbd1f2caff0))
* **styles:** backgroundImage gradients and boxShadow, so a panel stays a box ([#348](https://github.com/sidorares/react-x11/issues/348)) ([088fa78](https://github.com/sidorares/react-x11/commit/088fa78197cc1540f1a61589b2900b309118ca1e))
* **style:** the ink and the face travel down the tree — text inheritance, and :focus-within ([#270](https://github.com/sidorares/react-x11/issues/270)) ([40a170f](https://github.com/sidorares/react-x11/commit/40a170f159dad00b3b72e367ff217a654c565e43))
* **style:** the layout mirrors — direction, logical edges, and an RTL widget set ([#275](https://github.com/sidorares/react-x11/issues/275)) ([1d3f5b4](https://github.com/sidorares/react-x11/commit/1d3f5b47517a3304f53dd215583a989924140db1))
* **system:** the machine around the app ([#313](https://github.com/sidorares/react-x11/issues/313)) ([751f247](https://github.com/sidorares/react-x11/commit/751f24797d4920d6e750e5d1cb73879176a5cc03))
* Table — sticky header, resizable columns, virtualized rows ([#78](https://github.com/sidorares/react-x11/issues/78)) ([5e14c50](https://github.com/sidorares/react-x11/commit/5e14c50eb2e01b0ef0e6acfd6729bd001e75cd39))
* Tabs and SplitPane, and a showcase example that hosts the others ([#75](https://github.com/sidorares/react-x11/issues/75)) ([3861968](https://github.com/sidorares/react-x11/commit/3861968f9dc8f04313b8a548211f08f251b43bc0))
* **text:** fontVariationSettings, a variable font's axes on &lt;text&gt; ([#223](https://github.com/sidorares/react-x11/issues/223)) ([3099c18](https://github.com/sidorares/react-x11/commit/3099c18488fc92a3620ec84089d228755b407a5c))
* **text:** textOverflow and maxLines, so a cut name says it was cut ([#350](https://github.com/sidorares/react-x11/issues/350)) ([#354](https://github.com/sidorares/react-x11/issues/354)) ([4cd0c80](https://github.com/sidorares/react-x11/commit/4cd0c80307d1b88f269aa556154bddad89939901))
* **text:** textRendering, and it does not reflow ([#226](https://github.com/sidorares/react-x11/issues/226)) ([5813913](https://github.com/sidorares/react-x11/commit/58139136c13856de3b6895877da4fc784560cbf0))
* the value widgets pass a change event too, so one signature covers the library ([#146](https://github.com/sidorares/react-x11/issues/146)) ([85c4469](https://github.com/sidorares/react-x11/commit/85c4469571beeadeb1a984137bbbfb116d6ba067))
* theme tokens — $name style values ([#72](https://github.com/sidorares/react-x11/issues/72)) ([a926061](https://github.com/sidorares/react-x11/commit/a926061410cd418697320d917bb2cfc89cd89552))
* **theme:** the four things a screen says with colour, and a surface that is one ([#290](https://github.com/sidorares/react-x11/issues/290)) ([49fb2b3](https://github.com/sidorares/react-x11/commit/49fb2b30ec04f8d48291cb9e3d1dafee45194fc2))
* **theme:** the palette carries the type — fontFamily and monoFamily ([#264](https://github.com/sidorares/react-x11/issues/264)) ([ddb4b22](https://github.com/sidorares/react-x11/commit/ddb4b22acf7b7995b1e609b25da1595505708ef2)), closes [#261](https://github.com/sidorares/react-x11/issues/261)
* **tooltip:** element labels size themselves — measure hidden, place, then map ([#375](https://github.com/sidorares/react-x11/issues/375)) ([48db8e7](https://github.com/sidorares/react-x11/commit/48db8e7032e75d0570bb5af4b3ba578d5ca244d1)), closes [#368](https://github.com/sidorares/react-x11/issues/368)
* Tree — disclosure rows with a file-browser keyboard model ([#76](https://github.com/sidorares/react-x11/issues/76)) ([8912fb8](https://github.com/sidorares/react-x11/commit/8912fb88a71e329e38630f849d9f3aebc18587be))
* TypeScript declarations for the public API ([#83](https://github.com/sidorares/react-x11/issues/83)) ([cf40565](https://github.com/sidorares/react-x11/commit/cf40565838ec1457453d7541ca2ba2d00f4b4ce0))
* **types:** declarations that match the runtime — focus, kind, chords, invalidate ([#267](https://github.com/sidorares/react-x11/issues/267)) ([fe70192](https://github.com/sidorares/react-x11/commit/fe70192aeaccf6ddddc651221997056ff63ce626))
* undo and redo in &lt;textinput&gt; and &lt;textarea&gt; ([#84](https://github.com/sidorares/react-x11/issues/84)) ([5e433f4](https://github.com/sidorares/react-x11/commit/5e433f4c39a955d26ff4a44441b82679f8e8e469))
* window size queries — '[@width](https://github.com/width) &gt;= 600' style blocks ([#74](https://github.com/sidorares/react-x11/issues/74)) ([d50b17b](https://github.com/sidorares/react-x11/commit/d50b17b89b19308364215bbab59b821d3161187b))
* window states, undecorated windows, and a hidden pointer ([#135](https://github.com/sidorares/react-x11/issues/135)) ([2bb852a](https://github.com/sidorares/react-x11/commit/2bb852a16824e0c37a67af118c62c9d4f637ee31)), closes [#122](https://github.com/sidorares/react-x11/issues/122)
* **windows:** a bound the content decides — minWidth="auto" and friends ([#248](https://github.com/sidorares/react-x11/issues/248)) ([2c063ed](https://github.com/sidorares/react-x11/commit/2c063ed4007dd9e4326b71acd7e09140c63f823b))
* **window:** size a window from its content when it is not given one ([#228](https://github.com/sidorares/react-x11/issues/228)) ([8aa6c88](https://github.com/sidorares/react-x11/commit/8aa6c8835dc94156f869faf6c97dac21871babe2))
* **window:** transparent, for ARGB windows and rounded popups ([#208](https://github.com/sidorares/react-x11/issues/208)) ([a74a36a](https://github.com/sidorares/react-x11/commit/a74a36ab8c67036f2958af08bff4b3e0e843c5d6))
* **yoga:** give the layout engine a public home ([#320](https://github.com/sidorares/react-x11/issues/320)) ([3722ea5](https://github.com/sidorares/react-x11/commit/3722ea55d162bcb8a0970126887eca485d22bd39))


### Bug Fixes

* a throwing event handler no longer takes the process with it ([#136](https://github.com/sidorares/react-x11/issues/136)) ([af416bf](https://github.com/sidorares/react-x11/commit/af416bfbfc071808c655bf7567d8d876c5ce3014)), closes [#113](https://github.com/sidorares/react-x11/issues/113)
* a transition started by a prop change draws its own first frame ([#108](https://github.com/sidorares/react-x11/issues/108)) ([0ed08d1](https://github.com/sidorares/react-x11/commit/0ed08d13f462149768ddcb231838d55f4ed27a62))
* **anchor:** keep an open popup tracking its trigger ([#214](https://github.com/sidorares/react-x11/issues/214)) ([5c22ea4](https://github.com/sidorares/react-x11/commit/5c22ea4fc73e6a76205b8294562cc62233b1c015))
* **clipboard:** ICCCM timestamps on copy, paste, drop and drag-end release ([#167](https://github.com/sidorares/react-x11/issues/167)) ([cfbddc9](https://github.com/sidorares/react-x11/commit/cfbddc9c8712e4c0790b4e31b548ef7f93675cb6))
* **components:** a menu bar item is the same pill as the row it opens ([#245](https://github.com/sidorares/react-x11/issues/245)) ([7bad5dd](https://github.com/sidorares/react-x11/commit/7bad5dd95f836ce2b0b60432e1298dfe81054e3a))
* **components:** double click opens a row, and the table header stops fighting the pointer ([#240](https://github.com/sidorares/react-x11/issues/240)) ([aab98eb](https://github.com/sidorares/react-x11/commit/aab98eb76644d03e564ae92edda16262ff8c277b))
* **debug:** REACT_X11_NO_SCROLL_BLIT answers only to 1 ([#184](https://github.com/sidorares/react-x11/issues/184)) ([0fe5436](https://github.com/sidorares/react-x11/commit/0fe543665e73ec6a836ea2cb6c99010ae4b5b93b))
* **deps:** bump ntk to 7.6.1 ([#300](https://github.com/sidorares/react-x11/issues/300)) ([ceb9da5](https://github.com/sidorares/react-x11/commit/ceb9da51c22bf7d91da44656ff2db2d7fada647e))
* **deps:** ntk 5.1.0, which rasterizes small drawings locally ([#152](https://github.com/sidorares/react-x11/issues/152)) ([7e37112](https://github.com/sidorares/react-x11/commit/7e37112064257c75e49d01af014f695f72dcf5e7))
* **dialog:** a managed dialog draws its title once, in the frame ([#374](https://github.com/sidorares/react-x11/issues/374)) ([5d50923](https://github.com/sidorares/react-x11/commit/5d50923019e1000177584a8238579c53b6be9a4e)), closes [#370](https://github.com/sidorares/react-x11/issues/370)
* **dnd:** an async onDrop that rejects is reported, not fatal ([#243](https://github.com/sidorares/react-x11/issues/243)) ([0f70d51](https://github.com/sidorares/react-x11/commit/0f70d513704b06f75c494e10937c0499adcaf58d))
* **elements:** size &lt;image&gt; and &lt;svg&gt; by style, ink &lt;tex&gt; by style ([#175](https://github.com/sidorares/react-x11/issues/175)) ([64bf402](https://github.com/sidorares/react-x11/commit/64bf402268a8863db9c8e3fdc0d80781ae55347f)), closes [#118](https://github.com/sidorares/react-x11/issues/118)
* **events:** a key goes to the node that has focus, not to the window it landed on ([#332](https://github.com/sidorares/react-x11/issues/332)) ([331ecd0](https://github.com/sidorares/react-x11/commit/331ecd0bba73c038ad7b970f6dac722865fa5ac5)), closes [#331](https://github.com/sidorares/react-x11/issues/331)
* **events:** the caret follows the keyboard, not one of the windows sharing a focus ([#334](https://github.com/sidorares/react-x11/issues/334)) ([3457fcd](https://github.com/sidorares/react-x11/commit/3457fcd0096c416cac46d9dff396beadb6bd4fce)), closes [#333](https://github.com/sidorares/react-x11/issues/333)
* **gl:** useSupports('shaders') answers for the connection, not the machine ([#358](https://github.com/sidorares/react-x11/issues/358)) ([343c3f2](https://github.com/sidorares/react-x11/commit/343c3f20e8e7f6108342f1ffe7e54f018a4b055b)), closes [#357](https://github.com/sidorares/react-x11/issues/357)
* **layout:** the width a content floor is a height for ([#312](https://github.com/sidorares/react-x11/issues/312)) ([96ddcc0](https://github.com/sidorares/react-x11/commit/96ddcc077d1781959eb41881d049daf9f7fd2ce1)), closes [#311](https://github.com/sidorares/react-x11/issues/311)
* one ThemeProvider, one palette ([#132](https://github.com/sidorares/react-x11/issues/132)) ([6d13e13](https://github.com/sidorares/react-x11/commit/6d13e13105528998cd35c124006cd3c52174d62a)), closes [#119](https://github.com/sidorares/react-x11/issues/119)
* **paint:** a frame scheduled before the connection closed paints nothing ([#314](https://github.com/sidorares/react-x11/issues/314)) ([d9cbfad](https://github.com/sidorares/react-x11/commit/d9cbfad54be1b49a7beaba89f60f751662b7d2ae))
* **paint:** cull a node past a clipping ancestor's own box, not just the window's ([#212](https://github.com/sidorares/react-x11/issues/212)) ([d6a84df](https://github.com/sidorares/react-x11/commit/d6a84dfa9f98c6350e56f94d539e5c58b7826390)), closes [#211](https://github.com/sidorares/react-x11/issues/211)
* **popup:** a popup that declares nothing is a popup_menu, and the sheets say dropdown_menu ([#363](https://github.com/sidorares/react-x11/issues/363)) ([07d3684](https://github.com/sidorares/react-x11/commit/07d36842cc7400ae9a0ec9c8834652258aaa048a)), closes [#298](https://github.com/sidorares/react-x11/issues/298)
* popups anchor to the window, not to the corner of the screen ([#81](https://github.com/sidorares/react-x11/issues/81)) ([685f8ee](https://github.com/sidorares/react-x11/commit/685f8eea8e6eaef134f9d0afd8b8cef7b14910b4))
* **portal:** an abort that beats the portal's reply is not lost ([#247](https://github.com/sidorares/react-x11/issues/247)) ([24a67da](https://github.com/sidorares/react-x11/commit/24a67da078a20de9379d964a9a7a5c45ee8ef04b))
* row gaps in the feature grid, and bun as a JSX runner ([#97](https://github.com/sidorares/react-x11/issues/97)) ([4445a56](https://github.com/sidorares/react-x11/commit/4445a562c8d476b63ab81fac5913bc5592f03af0))
* **scripts:** read pixels back as RGBA, which is what ntk now hands over ([#177](https://github.com/sidorares/react-x11/issues/177)) ([a925745](https://github.com/sidorares/react-x11/commit/a925745f42ad1fa658531904aecc9f371b313b58))
* scrollbars can be dragged with the pointer ([#73](https://github.com/sidorares/react-x11/issues/73)) ([fcc95fd](https://github.com/sidorares/react-x11/commit/fcc95fda09580c0ffd76505fe27c7299ad744c6c))
* **scroll:** poison the blit when damage precedes the frame's first scrollTo ([#296](https://github.com/sidorares/react-x11/issues/296)) ([a1abc6d](https://github.com/sidorares/react-x11/commit/a1abc6d038ac4b85d0316b9b63429be35ed32884))
* **select:** a menu long enough to scroll swallowed every click ([#225](https://github.com/sidorares/react-x11/issues/225)) ([f6d9b28](https://github.com/sidorares/react-x11/commit/f6d9b281c7942bfef6c50045a6e793ba64fc3ea5))
* size a Select's menu to its longest option, not the selected one ([#109](https://github.com/sidorares/react-x11/issues/109)) ([249e6dd](https://github.com/sidorares/react-x11/commit/249e6dde2baa8cc9d66dd3f2d8340c69d1013fdd))
* stop passing DevTools a config it throws away ([#134](https://github.com/sidorares/react-x11/issues/134)) ([bcd1637](https://github.com/sidorares/react-x11/commit/bcd16379ec6d4dfce525751749099f74d7052ad9)), closes [#121](https://github.com/sidorares/react-x11/issues/121)
* stop tracking the node_modules symlink ([#382](https://github.com/sidorares/react-x11/issues/382)) ([87b3452](https://github.com/sidorares/react-x11/commit/87b34529d6f33cc99d380f3b36abb43acb0e4d09))
* straight alpha for GL and colour interpolation ([#101](https://github.com/sidorares/react-x11/issues/101)) ([b90596c](https://github.com/sidorares/react-x11/commit/b90596c684f3972df11fc4dceab20d7d6888cabb))
* **style:** a field is exactly as tall as the button beside it ([#327](https://github.com/sidorares/react-x11/issues/327)) ([c73c338](https://github.com/sidorares/react-x11/commit/c73c33878f84f6b8d434482f1e7ba338411fde96))
* **style:** a field's text sits where its capitals are centred, leading and all ([#328](https://github.com/sidorares/react-x11/issues/328)) ([32ee7cc](https://github.com/sidorares/react-x11/commit/32ee7cc71755485941f4949ee53f476ed9f79d47))
* **text:** a field reads the direction of the box it is in ([#342](https://github.com/sidorares/react-x11/issues/342)) ([2a0a7d4](https://github.com/sidorares/react-x11/commit/2a0a7d46708d13d83576b60cb7922dece9beb728)), closes [#341](https://github.com/sidorares/react-x11/issues/341)
* **text:** re-measure when a text style prop changes ([#222](https://github.com/sidorares/react-x11/issues/222)) ([2846e99](https://github.com/sidorares/react-x11/commit/2846e99d898b1fbbe3066932c149aba966e09b05))
* transitions start from now, not from the last frame drawn ([#80](https://github.com/sidorares/react-x11/issues/80)) ([7b9b5de](https://github.com/sidorares/react-x11/commit/7b9b5de57fc008bb73cd9e0e8862d9e02ef83bb4))
* **types:** a registered element is a DrawnNode again ([#294](https://github.com/sidorares/react-x11/issues/294)) ([9a51351](https://github.com/sidorares/react-x11/commit/9a51351548ff496201baa93c2f5ea0af15609055))
* **windows:** a move is not a resize ([#183](https://github.com/sidorares/react-x11/issues/183)) ([b5205ef](https://github.com/sidorares/react-x11/commit/b5205efe346a16a6be61c91a3597300464fe77ca))
* **windows:** don't map a &lt;window&gt; the same commit hides ([#244](https://github.com/sidorares/react-x11/issues/244)) ([dbf9e01](https://github.com/sidorares/react-x11/commit/dbf9e01f4d8622987093c9707ae0460cb720fd2d)), closes [#201](https://github.com/sidorares/react-x11/issues/201)
* **windows:** keep event props out of ntk's creation attributes ([#196](https://github.com/sidorares/react-x11/issues/196)) ([d72310c](https://github.com/sidorares/react-x11/commit/d72310ccfa307f02764693da136840d69539cd0b))
* **window:** the WM close button asks, instead of killing the connection ([#365](https://github.com/sidorares/react-x11/issues/365)) ([c55d50f](https://github.com/sidorares/react-x11/commit/c55d50fd53ac0b6e27cfd7d1178ec02f99e1ff82))


### Performance Improvements

* bound React updates to the nodes that actually changed ([#102](https://github.com/sidorares/react-x11/issues/102)) ([d3421d8](https://github.com/sidorares/react-x11/commit/d3421d894e252328658c35aad02688f88a9683a1))
* **boxes:** ride ntk 6.7.0's corner-glyph fast path, and see when a box misses it ([#220](https://github.com/sidorares/react-x11/issues/220)) ([091a8e5](https://github.com/sidorares/react-x11/commit/091a8e5df6aecee4a54f136b507b92521a221338))
* cache rendered &lt;svg&gt; and &lt;tex&gt; content, keyed on what is drawn ([#157](https://github.com/sidorares/react-x11/issues/157)) ([d5257ce](https://github.com/sidorares/react-x11/commit/d5257ce1a8a1b8f643f34753146cf5569ceba337))
* **deps:** ntk 8.3.0 — the rect-clip and picture-clip fixes land ([#384](https://github.com/sidorares/react-x11/issues/384)) ([084570e](https://github.com/sidorares/react-x11/commit/084570e0ceb74680eebe9e43264003f98f15996b))
* **events:** select XI2 on the first wheel, not at creation ([#383](https://github.com/sidorares/react-x11/issues/383)) ([9911657](https://github.com/sidorares/react-x11/commit/9911657e63beb99bf9ddd5ee15d1828deec118da))
* **events:** stop allocating per node per event on the pointer path ([#188](https://github.com/sidorares/react-x11/issues/188)) ([#194](https://github.com/sidorares/react-x11/issues/194)) ([ecc08c4](https://github.com/sidorares/react-x11/commit/ecc08c4ccd2f751b248e57877bf18f9d2a3ef11e))
* paint a region, not the box around it ([#106](https://github.com/sidorares/react-x11/issues/106)) ([66b951b](https://github.com/sidorares/react-x11/commit/66b951b6a73c616512d5c8a88359b8749864512a))
* **paint:** bound layout damage to what moved ([#186](https://github.com/sidorares/react-x11/issues/186)) ([#191](https://github.com/sidorares/react-x11/issues/191)) ([4ff8e7d](https://github.com/sidorares/react-x11/commit/4ff8e7dec717070bec704a0486a918cb0bdcd65e))
* **paint:** bound the invalidate sites that already know their rect ([#187](https://github.com/sidorares/react-x11/issues/187)) ([#193](https://github.com/sidorares/react-x11/issues/193)) ([3f1891b](https://github.com/sidorares/react-x11/commit/3f1891bdf1d083484d4866431981cca640e0b3fa))
* **protocol:** checkbox-hover protocol audit — event mask at CreateWindow, concurrent startup probes, hover-frame bench ([#381](https://github.com/sidorares/react-x11/issues/381)) ([a127916](https://github.com/sidorares/react-x11/commit/a1279160d1341748b87e2cf6b66e9571d630198b))
* repaint only the region that changed ([#100](https://github.com/sidorares/react-x11/issues/100)) ([35ed595](https://github.com/sidorares/react-x11/commit/35ed595c4053b104e747a249fb7fcc8687e72f1c))
* scroll a viewport by blitting the surviving band, repainting only the exposed strip ([#139](https://github.com/sidorares/react-x11/issues/139)) ([d4786f1](https://github.com/sidorares/react-x11/commit/d4786f121c48ca262d608ad78beb9fd1f16a6c70))
* **startup:** overlap the engine load with the connection, and gate the pixels ([#386](https://github.com/sidorares/react-x11/issues/386)) ([3325c27](https://github.com/sidorares/react-x11/commit/3325c27d88dad8a2989bb6db9c89c24f30ed0e57))
* **text:** only the lines on screen, and all of them in one request ([#285](https://github.com/sidorares/react-x11/issues/285)) ([f642deb](https://github.com/sidorares/react-x11/commit/f642debe674d1f8c8de67754ba98f7aea7845021))
* **windows:** only ask where the window is when it actually moved ([#195](https://github.com/sidorares/react-x11/issues/195)) ([b844736](https://github.com/sidorares/react-x11/commit/b844736a8b20a64ec79289859948d4747f74f4b8))


### Build System

* **deps:** ntk 8 ([#324](https://github.com/sidorares/react-x11/issues/324)) ([a69cc15](https://github.com/sidorares/react-x11/commit/a69cc152e818f1c7c194bed5f2ea4aa2e92c8119))

## [1.2.0](https://github.com/sidorares/react-x11/compare/v1.1.0...v1.2.0) (2026-07-28)


### Features

* child window stacking follows JSX order and zIndex ([#66](https://github.com/sidorares/react-x11/issues/66)) ([557d446](https://github.com/sidorares/react-x11/commit/557d44659567ad54eeed728489a6bd46a8a1e784))

## [1.1.0](https://github.com/sidorares/react-x11/compare/v1.0.0...v1.1.0) (2026-07-28)


### Features

* click-to-component — Alt/Option+Click opens the source in your editor ([#65](https://github.com/sidorares/react-x11/issues/65)) ([cf4bfa2](https://github.com/sidorares/react-x11/commit/cf4bfa294a12152613749125d941e96c69ba639a))
* **examples:** hot reloading with React Fast Refresh for the tasks example ([#62](https://github.com/sidorares/react-x11/issues/62)) ([cb94f5e](https://github.com/sidorares/react-x11/commit/cb94f5e3dce587c2e2d331a4e6baf0cdcc939326))

## 1.0.0 (2026-07-27)


### ⚠ BREAKING CHANGES

* package is now ESM ("type": "module"); raw strings are only legal inside <text>; event handler props are dispatched synthetically instead of being registered on the ntk window at creation.

### Features

* &lt;window onCloseRequest&gt; + examples overhaul (fixed xeyes, multi-window demo, shared Button) ([ceb0760](https://github.com/sidorares/react-x11/commit/ceb076070c2f6bc42daca46ad97989a80054caa2))
* 3D over indirect GLX — &lt;glarea&gt; surface and the &lt;mesh&gt; scene tree ([#50](https://github.com/sidorares/react-x11/issues/50)) ([7e30643](https://github.com/sidorares/react-x11/commit/7e306434996a64d5abbef7c3e53396ab92d61d19))
* adopt ntk 3.3.0 caret API, README overhaul, docs/ API reference ([768631b](https://github.com/sidorares/react-x11/commit/768631b40a667ebf62bc921bf7b8f14b0a396631))
* adopt ntk 3.3.0 caret API; README overhaul; docs/ API reference ([86fb6f7](https://github.com/sidorares/react-x11/commit/86fb6f78e88506f5533e50fc60ac6c7eec024df2))
* bump ntk to ^3.4.0 — async rich content reflows via onInvalidate ([1a67aa1](https://github.com/sidorares/react-x11/commit/1a67aa107c0273c075e7ec862d7bac9e69e54426))
* create X11 windows top-down in the commit phase ([10ee29e](https://github.com/sidorares/react-x11/commit/10ee29e1ef775f383a0ddb3c5a60a06326e2a3e3))
* create X11 windows top-down in the commit phase ([c43453f](https://github.com/sidorares/react-x11/commit/c43453f89a32d6c97072f68b784f5582aaa4656f)), closes [#4](https://github.com/sidorares/react-x11/issues/4)
* **examples:** live markdown preview in the widget gallery ([#60](https://github.com/sidorares/react-x11/issues/60)) ([54bb09f](https://github.com/sidorares/react-x11/commit/54bb09fafd4b8f43ac4d7927a56b12c1e8545ccd))
* lights and lit materials ([#51](https://github.com/sidorares/react-x11/issues/51)) ([84393b4](https://github.com/sidorares/react-x11/commit/84393b4fd5a9c6351b2f930df1c25ce105da85d9))
* MenuBar and ContextMenu on useAnchor; guard 'transparent' colours ([#40](https://github.com/sidorares/react-x11/issues/40)) ([3231341](https://github.com/sidorares/react-x11/commit/3231341c7afb1ee823dbd43845f0ddbcccf0d3e3))
* modernize renderer to React 19 and revive project tooling ([2054f3a](https://github.com/sidorares/react-x11/commit/2054f3aba815d5a476a80f3f05424d90c0ad0c4c))
* modernize renderer to React 19 and revive project tooling ([0b43b33](https://github.com/sidorares/react-x11/commit/0b43b3314bb39cead42ffaf726dd7da3469aa92f))
* nested submenus for MenuBar and ContextMenu ([#41](https://github.com/sidorares/react-x11/issues/41)) ([80fd2bd](https://github.com/sidorares/react-x11/commit/80fd2bd74d8073eebea21ca478f00976ad4a25ea))
* PageUp/PageDown in Select and the menus ([#48](https://github.com/sidorares/react-x11/issues/48)) ([000a538](https://github.com/sidorares/react-x11/commit/000a538d5ad4176c45e2e9b9a6a5cce98092eb3f))
* pointer capture for userland, and a Slider built on it ([#38](https://github.com/sidorares/react-x11/issues/38)) ([d512dd2](https://github.com/sidorares/react-x11/commit/d512dd2b1abfa80aed0e2eda6d5062c076be65b7))
* React DevTools highlight-on-hover ([16b3523](https://github.com/sidorares/react-x11/commit/16b35232ba4caf6e241f4b478118d813be7b1660))
* React DevTools highlight-on-hover ([4e085d6](https://github.com/sidorares/react-x11/commit/4e085d6bf753e1d6b6d727aa92ef2678c4d676d5))
* React-DOM-style content for rich elements — SVG JSX children, string children for markdown/html/tex ([ca3426c](https://github.com/sidorares/react-x11/commit/ca3426c62f48e33877ed0dcc9c3e4410d6fe34c2))
* require ntk 3 as a runtime dependency and add end-to-end test ([c7252e0](https://github.com/sidorares/react-x11/commit/c7252e0ee976b89e28f1cc9bcf8a69149cbf0327))
* retained widget renderer with yoga layout, synthetic events, and drawn elements ([1a9afcd](https://github.com/sidorares/react-x11/commit/1a9afcd8d2eff062a2da320d9d058a4fe467b2aa))
* rich-content elements &lt;markdown&gt;, &lt;html&gt;, &lt;svg&gt;, &lt;tex&gt; ([cc45347](https://github.com/sidorares/react-x11/commit/cc45347308d31745ac31c4aa5aa1748f4da659da))
* rich-content elements &lt;markdown&gt;, &lt;html&gt;, &lt;svg&gt;, &lt;tex&gt; ([fa9e014](https://github.com/sidorares/react-x11/commit/fa9e0141a5e764c2e67665866e0f97f660788e5e))
* safe-polygon hover for submenus and tooltips ([#55](https://github.com/sidorares/react-x11/issues/55)) ([d25d1a8](https://github.com/sidorares/react-x11/commit/d25d1a8c66454137525e776f54f99380b09e6fe2))
* screenshots:framed — capture examples with the WM's window frame ([#36](https://github.com/sidorares/react-x11/issues/36)) ([c48b54b](https://github.com/sidorares/react-x11/commit/c48b54b5ac9ff7b180cea12c48b39139f5ac7dd5))
* Select keyboard navigation + scrollview scrollIntoView ([#34](https://github.com/sidorares/react-x11/issues/34)) ([7dc5fa4](https://github.com/sidorares/react-x11/commit/7dc5fa490c76a37ecc449be7fcf178f12c97bd84))
* Select widget component, double-click word selection, form example ([7fabae8](https://github.com/sidorares/react-x11/commit/7fabae8173a1b30da55d5c44db1731b2bb559e0e))
* Select widget component, double-click word selection, form example ([70324ae](https://github.com/sidorares/react-x11/commit/70324ae17b6c6f1156741c5214e917bf57431fd5))
* tab order, focus scopes, and a Dialog built on them ([#61](https://github.com/sidorares/react-x11/issues/61)) ([177a8cd](https://github.com/sidorares/react-x11/commit/177a8cdd9e2779baf1ec858b55ea5fa9aedb1702))
* textarea/textinput polish — word movement, PageUp/Down, shift+click, scrollbar ([#44](https://github.com/sidorares/react-x11/issues/44)) ([c253382](https://github.com/sidorares/react-x11/commit/c25338233a056a2b9894d5debdef801e7977f949))
* textures and pointer events on meshes ([#53](https://github.com/sidorares/react-x11/issues/53)) ([0890947](https://github.com/sidorares/react-x11/commit/0890947033d3c834e8c2eb06e1a6e14f0cc2cdb1))
* type-ahead in Select and the menus ([#42](https://github.com/sidorares/react-x11/issues/42)) ([0c0dbdd](https://github.com/sidorares/react-x11/commit/0c0dbdd2f531d815edd2d0a2da060d91cbb98a96))
* useAnchor/anchorRect extracted from Select, and a Tooltip on it ([#39](https://github.com/sidorares/react-x11/issues/39)) ([f2af77e](https://github.com/sidorares/react-x11/commit/f2af77e4d227eee1f0e7498f9144c90147c68098))
* window focus, a public focus API, and menus that dismiss on an outside press ([#56](https://github.com/sidorares/react-x11/issues/56)) ([bb802fd](https://github.com/sidorares/react-x11/commit/bb802fd35c4f5a06ad80ce0767104781842feaf5))
* window manager hints as &lt;window&gt; props; type hint on &lt;popup&gt; ([#37](https://github.com/sidorares/react-x11/issues/37)) ([1c2f3ba](https://github.com/sidorares/react-x11/commit/1c2f3ba3bb3c93001803dc421692f49c72a42f0c))


### Bug Fixes

* distribute text leading below the ink evenly (CSS half-leading) ([471f47a](https://github.com/sidorares/react-x11/commit/471f47addc287d56bf034f25cc7795f811d1e673))
* distribute text leading evenly (CSS half-leading) — centered labels no longer ride high ([3f86954](https://github.com/sidorares/react-x11/commit/3f86954fde94ede618109631a5927a7992a4e4a0))
* make the DevTools bridge actually work with react-devtools-core 7 ([2a6d4a1](https://github.com/sidorares/react-x11/commit/2a6d4a141279ceb064f1c4be8afd524fc1c8ba92))
* pad the textinput selection/caret marker around the glyph ink ([d66521a](https://github.com/sidorares/react-x11/commit/d66521ae9d52ec8304c58dbcbdf79e49cfdd2faf))
* satisfy DevTools' DOM-ish host-instance contract so highlight works ([334ab2b](https://github.com/sidorares/react-x11/commit/334ab2b6dd853fcd92bc6a0165bb6057d0f5364b))
* scrollview sizing, image aspect ratio, and examples that predate the ([#57](https://github.com/sidorares/react-x11/issues/57)) ([ccb2516](https://github.com/sidorares/react-x11/commit/ccb2516133723894c727e885a7d553d0feb00860))
* Slider and ProgressBar no longer inflate the box they sit in ([#58](https://github.com/sidorares/react-x11/issues/58)) ([c5ae735](https://github.com/sidorares/react-x11/commit/c5ae735e5f153cddec7a79b895bd9b6946b60d1b))
* textinput caret stuck when typing trailing spaces ([89794cf](https://github.com/sidorares/react-x11/commit/89794cfa7c80f3a4a64f516e8cb8fdafb422e1d6))
* textinput caret stuck when typing trailing spaces ([035dac0](https://github.com/sidorares/react-x11/commit/035dac0294920659bfca307781eaf9d990fd7982))
