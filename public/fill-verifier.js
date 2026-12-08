// The WASM instance is local to this verification. Concurrent tickets never share buffers.
export async function loadVerifier(signal) {
  const response = await fetch("/verify/fill_verifier.wasm",{mode:"same-origin",signal});
  if (!response.ok) throw Error("Verifier download failed (HTTP " + response.status + ").");
  const {instance} = await WebAssembly.instantiateStreaming(response);
  return verifierFor(instance);
}

export function verifierFor(instance) {
  const api = instance.exports;
  return (raw) => {
    // Pass original JSON text through to Rust so RPC u64 values never pass through JS Number.
    const input = new TextEncoder().encode(raw);
    const ptr = api.input_buffer(input.length);
    if (!ptr) throw Error("The source response exceeds the verifier limit.");
    new Uint8Array(api.memory.buffer,ptr,input.length).set(input);
    const length = api.evaluate();
    return JSON.parse(new TextDecoder().decode(new Uint8Array(api.memory.buffer,api.output_buffer(),length)));
  };
}
