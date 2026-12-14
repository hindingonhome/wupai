// Shared by the native, desktop offline and mobile offline builds.
module.exports = [
  ['./assets/mobile-museum.hdr', 'application/octet-stream'],
  ['./assets/decoders/draco_decoder.wasm', 'application/wasm'],
  ['./assets/decoders/draco_wasm_wrapper.js', 'text/javascript'],
  ['./assets/decoders/draco_decoder.js', 'text/javascript'],
  ['./assets/decoders/rhino3dm.js', 'text/javascript'],
  ['./assets/decoders/rhino3dm.wasm', 'application/wasm'],
  ['./assets/decoders/occt-import-js.js', 'text/javascript'],
  ['./assets/decoders/occt-import-js.wasm', 'application/wasm']
];
